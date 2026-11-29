import { HttpError } from '../../lib/httpError.js';
import { paging, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { quizOptions } from './options.js';
import { SORTS } from './quizzes.model.js';
import { DEFAULTS, MAX_AUDIENCE, readSettings, time } from './rules.js';

export const notFound = () => new HttpError(404, 'not_found', 'Quiz not found');
const conflict = (code, message) => new HttpError(409, code, message);

export function quizzesService({ db, model }) {
  /** A quiz that exists and is not in Deleted. */
  const live = async (id) => {
    const quiz = await model.find(id);
    if (!quiz || quiz.deletedAt) throw notFound();
    return quiz;
  };

  async function audienceFrom(body) {
    const wanted = v.idList(body.studentIds, { max: MAX_AUDIENCE });
    const students = await model.studentsAmong(wanted);
    if (students.length !== wanted.length) throw v.bad('Some chosen students no longer exist');
    return students;
  }

  /**
   * The sections a quiz is to be limited to; [] for the whole audience, null to leave it as it is.
   * A limit only means something with one year, so changing who takes the quiz drops an old one.
   */
  async function sectionsFrom(body, columns, current = null) {
    if (columns.visibility !== 'all' || !columns.target_year) return [];
    if (body && 'sectionIds' in body) {
      if (!Array.isArray(body.sectionIds)) throw v.bad('Choose sections');
      if (!body.sectionIds.length) return [];
      const ids = v.idList(body.sectionIds, { max: 100 });
      if ((await model.countSections(ids, columns.target_year)) !== ids.length) throw v.bad(`Choose sections of year ${columns.target_year}`);
      return ids;
    }
    return current && current.targetYear !== columns.target_year ? [] : null;
  }

  async function checkSubject(columns) {
    if (!(await model.subjectExists(columns.subject_id))) throw v.bad('That subject does not exist');
  }

  /** Why this quiz cannot be published yet, or null. */
  function blocker(quiz) {
    if (!quiz.questionCount) return 'Add at least one question before publishing';
    if (quiz.questionsPerStudent && quiz.questionsPerStudent > quiz.questionCount) {
      return `Each student gets ${quiz.questionsPerStudent} questions but there are only ${quiz.questionCount}`;
    }
    if (quiz.visibility === 'selected' && !quiz.audienceCount) return 'Choose at least one student';
    if (quiz.closesAt && quiz.closesAt <= new Date()) return 'The last date and time has already passed';
    if (!quiz.subjectId) return 'Choose a subject';
    return null;
  }

  return {
    options: () => quizOptions(db),

    async list(query, user) {
      const page = paging(query, { size: 12, max: 50 });
      const filters = {
        deleted: query.tab === 'deleted',
        search: typeof query.search === 'string' ? query.search.trim().slice(0, 80) : '',
        subjectId: v.optionalId(query.subjectId, 'Subject'),
        mine: query.mine === '1' ? user.id : null,
      };
      const status = ['live', 'draft', 'upcoming', 'closed'].includes(query.status) ? query.status : null;
      const sort = Object.hasOwn(SORTS, query.sort) ? query.sort : 'recent';
      const result = await model.list(filters, { status, sort, ...page });
      return { ...result, page: page.page, limit: page.limit };
    },

    async get(id) {
      const quiz = await live(id);
      const students = quiz.visibility === 'selected' ? await model.audience(id) : [];
      return { ...quiz, students, sectionIds: quiz.bySection ? await model.sectionsOf(id) : [] };
    },

    async create(body, user) {
      const options = await quizOptions(db);
      const current = { ...DEFAULTS, proctored: options.proctorDefault, questionTypes: [options.questionTypes[0]] };
      const columns = readSettings(body, current, options);
      await checkSubject(columns);
      const students = columns.visibility === 'selected' && body.studentIds?.length ? await audienceFrom(body) : [];
      const sections = await sectionsFrom(body, columns);
      const id = await withTransaction(db, async (connection) => {
        const quizId = await model.insert(connection, columns, user.id);
        await model.setAudience(connection, quizId, students);
        if (sections?.length) await model.setSections(connection, quizId, sections);
        return quizId;
      });
      return this.get(id);
    },

    async update(id, body) {
      const quiz = await live(id);
      const columns = readSettings(body, quiz, await quizOptions(db));
      await checkSubject(columns);
      if (quiz.locked && columns.questions_per_student !== quiz.questionsPerStudent) {
        throw conflict('locked', 'Students have started, so the number of questions per student cannot change');
      }
      const removed = quiz.questionTypes.filter((type) => !columns.question_types.includes(type));
      if (removed.length) {
        const [[{ n }]] = await db.execute(`SELECT COUNT(*) AS n FROM questions WHERE test_id = ? AND kind IN (${removed.map(() => '?').join(', ')})`, [id, ...removed]);
        if (n) throw conflict('in_use', `${n} question(s) use a type you removed. Delete them first.`);
      }
      const students = columns.visibility === 'selected' && body && 'studentIds' in body
        ? (body.studentIds?.length ? await audienceFrom(body) : [])
        : null;

      const sections = await sectionsFrom(body, columns, quiz);

      // A published quiz must stay publishable.
      if (quiz.status === 'live' || quiz.status === 'upcoming') {
        const next = {
          ...quiz, questionsPerStudent: columns.questions_per_student, visibility: columns.visibility, subjectId: columns.subject_id,
          closesAt: columns.closes_at, audienceCount: students ? students.length : quiz.visibility === columns.visibility ? quiz.audienceCount : 0,
        };
        const why = blocker(next);
        if (why) throw conflict('published', `${why}. Unpublish or close the quiz first.`);
      }
      // A closed quiz is opened again with Reopen, not by moving its date.
      if (quiz.status === 'closed' && columns.closes_at?.getTime() !== quiz.closesAt?.getTime()) {
        throw conflict('closed', 'Use Reopen to set a new last date for a closed quiz');
      }

      await withTransaction(db, async (connection) => {
        await model.lock(connection, id);
        await model.update(connection, id, columns);
        if (columns.visibility === 'all') await model.setAudience(connection, id, []);
        else if (students) await model.setAudience(connection, id, students);
        if (sections) await model.setSections(connection, id, sections);
      });
      return this.get(id);
    },

    async publish(id) {
      const quiz = await live(id);
      if (quiz.status !== 'draft') throw conflict('state', 'Only a draft can be published');
      const why = blocker(quiz);
      if (why) throw conflict('not_ready', why);
      await db.execute("UPDATE tests SET status = 'live' WHERE id = ? AND status = 'draft'", [id]);
      return this.get(id);
    },

    async unpublish(id) {
      const quiz = await live(id);
      if (quiz.status === 'draft') throw conflict('state', 'This quiz is already a draft');
      if (quiz.locked) throw conflict('locked', 'Students have already started. Close the quiz instead.');
      await db.execute("UPDATE tests SET status = 'draft' WHERE id = ?", [id]);
      return this.get(id);
    },

    async close(id) {
      const quiz = await live(id);
      if (quiz.status !== 'live' && quiz.status !== 'upcoming') throw conflict('state', 'This quiz is not open');
      // closes_at records when it closed.
      await db.execute("UPDATE tests SET status = 'completed', closes_at = UTC_TIMESTAMP(), opens_at = IF(opens_at > UTC_TIMESTAMP(), NULL, opens_at) WHERE id = ?", [id]);
      return this.get(id);
    },

    async reopen(id, body) {
      const quiz = await live(id);
      if (quiz.status !== 'closed') throw conflict('state', 'This quiz is not closed');
      const closesAt = time(body?.closesAt, 'Last date and time');
      if (closesAt && closesAt <= new Date()) throw v.bad('The new last date must be in the future');
      const why = blocker({ ...quiz, closesAt });
      if (why) throw conflict('not_ready', why);
      await db.execute("UPDATE tests SET status = 'live', closes_at = ?, opens_at = NULL WHERE id = ?", [closesAt, id]);
      return this.get(id);
    },

    async remove(id) {
      await live(id);
      await db.execute('UPDATE tests SET deleted_at = UTC_TIMESTAMP() WHERE id = ? AND deleted_at IS NULL', [id]);
    },

    async restore(id) {
      const quiz = await model.find(id);
      if (!quiz?.deletedAt) throw notFound();
      // Comes back as a draft, so nothing reaches students by surprise.
      await db.execute("UPDATE tests SET deleted_at = NULL, status = 'draft' WHERE id = ?", [id]);
      return this.get(id);
    },

    async purgePreview(id) {
      const quiz = await model.find(id);
      if (!quiz?.deletedAt) throw notFound();
      return { title: quiz.title, ...(await model.footprint(id)) };
    },

    async purge(id, body) {
      await this.purgePreview(id);
      if (body?.confirm !== 'DELETE') throw v.bad('Type DELETE to erase this quiz forever');
      await model.purge(id);
    },

    /** Roll numbers from a file or paste, matched to students. */
    async resolveStudents(body) {
      const list = body?.regIds;
      if (!Array.isArray(list) || !list.length) throw v.bad('No roll numbers found');
      if (list.length > MAX_AUDIENCE) throw v.bad(`At most ${MAX_AUDIENCE} roll numbers`);
      const wanted = [...new Set(list.map((item) => String(item ?? '').trim().toUpperCase()).filter(Boolean))];
      const valid = wanted.filter((item) => /^[A-Z0-9_-]{4,24}$/.test(item));
      const students = await model.studentsByRegId(valid);
      const found = new Set(students.map((student) => student.regId.toUpperCase()));
      return { students, unknown: wanted.filter((item) => !found.has(item)).map((item) => item.slice(0, 40)) };
    },
  };
}
