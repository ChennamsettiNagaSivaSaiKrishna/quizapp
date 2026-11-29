// What faculty see about a quiz: who is taking it, who has submitted, the ranking, attempts and results.
import { HttpError } from '../../lib/httpError.js';
import { paging, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { deadlineOf } from '../attempts/clock.js';
import { isCorrect } from '../attempts/grade.js';
import { notFound } from '../quizzes/quizzes.service.js';

export const TAKING_MS = 2 * 60_000;
export const PAGE_SIZE = 20;
const MAX_EXTRA = 20;
const GROUPS = ['taking', 'submitted', 'notStarted'];

export const percentOf = (score, total) => (total ? Math.round((score / total) * 100) : 0);
const seconds = (attempt) => Math.max(0, Math.round((attempt.submittedAt - attempt.startedAt) / 1000));

/** Higher score, then less time, then the earlier submission. Every place is one student. */
const byRank = (a, b) =>
  b.counted.score - a.counted.score ||
  (a.counted.submittedAt - a.counted.startedAt) - (b.counted.submittedAt - b.counted.startedAt) ||
  a.counted.submittedAt - b.counted.submittedAt ||
  a.counted.id - b.counted.id;

const matches = (search) => {
  const term = typeof search === 'string' ? search.trim().toLowerCase().slice(0, 80) : '';
  return (person) => !term || person.regId.toLowerCase().includes(term) || person.name.toLowerCase().includes(term);
};

const slice = (list, query) => {
  const { page } = paging(query, { size: PAGE_SIZE, max: PAGE_SIZE });
  const last = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const at = Math.min(page, last);
  return { items: list.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE), total: list.length, page: at, limit: PAGE_SIZE };
};

export function resultsService({ db, model, quizzes, exams }) {
  async function quizOr404(quizId) {
    const quiz = await quizzes.find(quizId);
    if (!quiz || quiz.deletedAt) throw notFound();
    return quiz;
  }

  /** Every student of one quiz with their attempts, and which group each is in. */
  async function roster(quiz, now = Date.now()) {
    const [students, attempts] = await Promise.all([model.students(quiz.id), model.attempts(quiz.id)]);
    const byUser = Map.groupBy(attempts, (attempt) => attempt.userId);
    return students.map((student) => {
      const own = byUser.get(student.id) ?? [];
      const open = own.find((attempt) => !attempt.submittedAt) ?? null;
      const counted = own.find((attempt) => attempt.counted && attempt.submittedAt) ?? null;
      const taking = Boolean(open) && now - open.lastSeenAt.getTime() < TAKING_MS;
      const notStarted = student.inAudience && !counted && !taking;
      return {
        ...student,
        used: own.length,
        allowed: quiz.maxAttempts + student.extra,
        open,
        counted,
        taking,
        notStarted,
        // Opened the paper, then the page went quiet.
        left: notStarted && Boolean(open),
        warnings: own.reduce((sum, attempt) => sum + attempt.violations, 0),
      };
    });
  }

  const tally = (quiz, people) => ({
    taking: people.filter((person) => person.taking).length,
    submitted: people.filter((person) => person.counted).length,
    notStarted: people.filter((person) => person.notStarted).length,
    eligible: people.filter((person) => person.inAudience).length,
    closed: quiz.status === 'closed',
  });

  const who = (person) => ({ id: person.id, regId: person.regId, name: person.name, year: person.year });

  const submittedRow = (person, index) => ({
    ...who(person),
    rank: index + 1,
    score: person.counted.score,
    total: person.counted.total,
    percent: percentOf(person.counted.score, person.counted.total),
    timeSec: seconds(person.counted),
    submittedAt: person.counted.submittedAt,
    reason: person.counted.reason,
    warnings: person.warnings,
    used: person.used,
  });

  async function counts(quiz) {
    return tally(quiz, await roster(quiz));
  }

  return {
    /** Adds the three head counts to the quiz cards that show them. */
    async addCounts(list) {
      await exams.settleExpired();
      const items = await Promise.all(list.items.map(async (quiz) =>
        (quiz.deletedAt || quiz.status === 'draft' || quiz.status === 'upcoming' ? quiz : { ...quiz, counts: await counts(quiz) })));
      return { ...list, items };
    },

    /** The dashboard: quizzes open now, and the last few that closed. */
    async overview() {
      await exams.settleExpired();
      const card = async (quiz) => {
        const people = await roster(quiz);
        const scores = people.filter((person) => person.counted).map((person) => percentOf(person.counted.score, person.counted.total));
        return {
          id: quiz.id,
          title: quiz.title,
          subject: quiz.subject,
          status: quiz.status,
          closesAt: quiz.closesAt,
          proctored: quiz.proctored,
          locked: quiz.locked,
          counts: tally(quiz, people),
          average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
        };
      };
      const first = async (status, sort, limit) =>
        (await quizzes.list({ deleted: false, search: '', subjectId: null, mine: null }, { status, sort, limit, offset: 0 })).items;
      const [live, closed] = await Promise.all([first('live', 'closing', 20), first('closed', 'closed', 5)]);
      return { live: await Promise.all(live.map(card)), closed: await Promise.all(closed.map(card)), serverNow: new Date() };
    },

    /** One group of the side panel, 20 per page. */
    async people(quizId, query) {
      await exams.settleExpired(quizId);
      const quiz = await quizOr404(quizId);
      const now = Date.now();
      // With a section chosen, its counts and places are the section's own.
      const sectionId = v.optionalId(query.section, 'Section');
      const everyone = (await roster(quiz, now)).filter((person) => !sectionId || person.sectionId === sectionId);
      const group = GROUPS.includes(query.group) ? query.group : 'submitted';
      let rows;
      if (group === 'submitted') {
        // Ranked before searching, so a found student keeps their true place.
        rows = everyone.filter((person) => person.counted).sort(byRank).map(submittedRow);
      } else if (group === 'taking') {
        rows = everyone.filter((person) => person.taking).map((person) => ({
          ...who(person),
          startedAt: person.open.startedAt,
          remainingMs: Math.max(0, deadlineOf(person.open, quiz) - now),
          answered: person.open.answered ?? 0,
          asked: person.open.asked ?? 0,
          warnings: person.open.violations,
          attemptNo: person.open.attemptNo,
        }));
      } else {
        rows = everyone.filter((person) => person.notStarted).map((person) => ({ ...who(person), left: person.left }));
      }
      return { quiz: { id: quiz.id, title: quiz.title, status: quiz.status }, counts: tally(quiz, everyone), group, ...slice(rows.filter(matches(query.search)), query) };
    },

    /** The attempts dialog: every eligible student with what they have used. */
    async attempts(quizId, query) {
      await exams.settleExpired(quizId);
      const quiz = await quizOr404(quizId);
      const everyone = (await roster(quiz)).filter((person) => person.inAudience || person.used);
      const found = everyone.filter(matches(query.search)).map((person) => ({ ...who(person), used: person.used, allowed: person.allowed, extra: person.extra }));
      return { quiz: { id: quiz.id, title: quiz.title, maxAttempts: quiz.maxAttempts }, ids: found.map((person) => person.id), ...slice(found, query) };
    },

    /** Gives (+1) or takes back (-1) one extra attempt. Never below what a student has used. */
    async grant(quizId, body, user) {
      const quiz = await quizOr404(quizId);
      if (quiz.status === 'draft') throw new HttpError(409, 'state', 'Publish the quiz first');
      const change = body?.change;
      if (change !== 1 && change !== -1) throw v.bad('Choose to give or remove an attempt');
      const wanted = v.idList(body?.userIds, { max: 5000 }).sort((a, b) => a - b);
      const eligible = new Set((await roster(quiz)).filter((person) => person.inAudience || person.used).map((person) => person.id));
      if (!wanted.every((id) => eligible.has(id))) throw v.bad('Some chosen students do not take this quiz');

      return withTransaction(db, async (connection) => {
        let changed = 0;
        for (const userId of wanted) {
          const { used, extra } = await model.lockedUse(connection, quizId, userId);
          // The quiz's own number stays; only extras are taken back, and never a used one.
          const floor = Math.max(0, used - quiz.maxAttempts);
          const next = change === 1 ? Math.min(MAX_EXTRA, extra + 1) : Math.max(Math.min(extra, floor), extra - 1);
          if (next === extra) continue;
          await model.setExtra(connection, quizId, userId, next, user.id);
          changed += 1;
        }
        return { changed, unchanged: wanted.length - changed };
      });
    },

    /** Everything the results download needs: each student's answers, then who did not attempt. */
    async results(quizId) {
      await exams.settleExpired(quizId);
      const quiz = await quizOr404(quizId);
      if (quiz.status === 'draft') throw new HttpError(409, 'state', 'A draft has no results');
      const [everyone, questions, papers] = await Promise.all([roster(quiz), model.questions([quizId]), model.countedPapers([quizId])]);
      const paperOf = new Map(papers.map((item) => [item.userId, item]));
      const letter = (index) => String.fromCharCode(65 + index);
      const shown = (question, value) =>
        question.kind === 'mcq' ? letter(value) : question.kind === 'tf' ? question.options[value] : value;

      const rows = everyone.filter((person) => person.counted).sort(byRank).map((person, index) => {
        const paper = paperOf.get(person.id);
        const given = new Set(paper.paper.map((item) => item.q));
        const answers = questions.map((question) => {
          // A random set means some students never saw this question.
          if (!given.has(question.id)) return { state: 'absent', text: '' };
          const value = paper.state.answers[question.id];
          if (value === undefined) return { state: 'skipped', text: '' };
          return { state: isCorrect(question, value) ? 'right' : 'wrong', text: shown(question, value) };
        });
        const attempted = answers.filter((answer) => answer.state === 'right' || answer.state === 'wrong').length;
        return { ...submittedRow(person, index), answers, attempted, skipped: person.counted.total - attempted };
      });

      return {
        quiz: { id: quiz.id, title: quiz.title, subject: quiz.subject, status: quiz.status },
        questions: questions.map((question, index) => ({
          number: index + 1,
          body: question.body,
          key: question.kind === 'typed' ? question.accepted.join(' / ') : shown(question, question.answerIdx),
        })),
        rows,
        notAttempted: everyone.filter((person) => !person.counted && person.inAudience).map((person) => ({ ...who(person), used: person.used, left: Boolean(person.open) })),
        generatedAt: new Date(),
      };
    },

    roster,
  };
}
