// Coding practice: only faculty add problems; faculty and team leads assign them. Codeforces solves
// are read from Codeforces; solves elsewhere are shown by screenshot and confirmed by a person
// (see proof.service.js). Both earn the same XP, once for each problem.
import { randomBytes, randomInt } from 'node:crypto';
import { HttpError } from '../../lib/httpError.js';
import { isDuplicate, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { sectionLabel } from '../classes/placement.js';
import { day } from '../teams/rules.js';
import {
  CHALLENGE_MS, CHALLENGES, challengeUrl, CODING_XP, codeforcesKey, description as readDescription, handle as readHandle, MAX_PROBLEMS, platformName, readProblemLink, solvedFrom,
} from './rules.js';

const notFound = (what) => new HttpError(404, 'not_found', `${what} not found`);
const forbidden = (message) => new HttpError(403, 'forbidden', message);
const conflict = (message) => new HttpError(409, 'conflict', message);
const CHECK_EVERY_MS = 60_000;
export const UPLOAD_MAX = 200;
// A written problem has no link to tell copies apart by, so its title does.
const titleKey = (title) => title.trim().toLowerCase();
const VERIFY_EVERY_MS = 10_000;

const shape = (problem) => ({
  id: problem.id,
  title: problem.title,
  url: problem.url,
  platform: platformName(problem),
  auto: problem.platform === 'codeforces',
  written: problem.platform === 'own',
  description: problem.description,
  xp: CODING_XP,
});

/** "assigned to year 2, by 2 team leads" */
function assignedWords(rows) {
  if (!rows.length) return '';
  const vias = new Set(rows.map((row) => row.via));
  const parts = [];
  if (vias.has('everyone')) parts.push('everyone');
  for (const via of [...vias].sort()) {
    if (via.startsWith('year:')) parts.push(`year ${via.slice(5)}`);
    if (via.startsWith('team:')) parts.push(via.slice(5));
    if (via.startsWith('section:')) parts.push(via.slice(8));
  }
  if (vias.has('chosen')) parts.push('chosen students');
  const leads = new Set(rows.filter((row) => row.via === 'lead' || row.via === 'topic').map((row) => row.assignedBy)).size;
  const to = parts.length ? `assigned to ${parts.join(', ')}` : '';
  const by = leads ? `${to ? 'and ' : 'assigned '}by ${leads === 1 ? 'a team lead' : `${leads} team leads`}` : '';
  return [to, by].filter(Boolean).join(' ');
}

export function codingService({ db, model, codeforces, proof }) {
  const verifiedAt = new Map(); // userId -> last try at proving a name

  async function problemIn(problemId) {
    const problem = await model.problem(problemId);
    if (!problem) throw notFound('Problem');
    return problem;
  }

  /** Reads one student's submissions and records what they have solved. Returns how many earned XP now. */
  async function refresh(userId) {
    const held = await model.handle(userId);
    if (!held?.verified) return 0;
    const open = await model.openCodeforces(userId);
    let earned = 0;
    if (open.length) {
      const submissions = await codeforces.submissions(held.handle, 50);
      for (const problem of open) {
        const found = solvedFrom(submissions, problem.problemKey, problem.createdAt);
        if (!found) continue;
        await withTransaction(db, async (connection) => {
          await model.markSolved(connection, problem.id, userId, found.at);
          if (found.earns && (await model.award(connection, userId, problem.problemKey, CODING_XP, new Date()))) earned += 1;
        });
      }
    }
    await model.checked(userId, new Date());
    return earned;
  }

  function handleView(held) {
    if (!held) return null;
    const waiting = !held.verified && held.challengeAt && Date.now() - held.challengeAt.getTime() < CHALLENGE_MS;
    return {
      name: held.handle,
      verified: Boolean(held.verified),
      checkedAt: held.checkedAt,
      challenge: waiting ? { problem: held.challengeKey.replace('-', ''), url: challengeUrl(held.challengeKey), endsInMs: CHALLENGE_MS - (Date.now() - held.challengeAt.getTime()) } : null,
    };
  }

  /** What a lead sees on the Coding page beyond their own problems. */
  async function leadView(userId) {
    const team = await model.teamLedBy(userId);
    if (!team) return null;
    const members = await model.activeStudents({ teamId: team.id });
    const [problems, assigned, toCheck] = await Promise.all([
      model.problems(), model.assignments({ userIds: members.map((m) => m.id) }), proof.waitingFor({ memberIds: members.map((m) => m.id) }, userId),
    ]);
    return {
      id: team.id,
      name: team.name,
      members: members.map(({ id, name }) => ({ id, name })),
      bank: problems.map(shape),
      assigned: problems
        .map((problem) => {
          const rows = assigned.filter((row) => row.problemId === problem.id);
          return rows.length && {
            ...shape(problem),
            students: rows.map((row) => ({
              id: row.userId, name: row.name, status: row.status ?? 'open', due: row.due, removable: row.via === 'lead' || row.via === 'topic',
            })),
          };
        })
        .filter(Boolean),
      toCheck,
    };
  }

  async function mine(user) {
    const [rows, held, xp, team, shots] = await Promise.all([
      model.mine(user.id), model.handle(user.id), model.codingXp(user.id), leadView(user.id), proof.mine(user.id),
    ]);
    return {
      handle: handleView(held),
      xpEarned: xp,
      xpEach: CODING_XP,
      items: rows.map((row) => ({
        ...shape(row),
        due: row.due,
        from: row.assignedBy === user.id ? 'you' : row.fromName ?? 'your faculty',
        fromLead: row.fromRole === 'student',
        status: row.status ?? 'open',
        // Who a waiting one is with: 'lead' or 'faculty'.
        stage: row.status === 'waiting' ? (Number(row.withLead) ? 'lead' : 'faculty') : null,
        earned: Number(row.earned ?? 0),
        proofUrl: row.proofUrl,
        note: row.note,
        reason: row.reason,
        solvedAt: row.solvedAt,
        sentAt: row.sentAt,
        shots: shots.get(row.id) ?? [],
      })),
      team,
    };
  }

  /** One new problem as it will be stored, from a link or written by the faculty. */
  function readProblem(body) {
    const linked = typeof body?.url === 'string' && body.url.trim() !== '';
    const link = linked ? readProblemLink(body.url) : { platform: 'own', key: `own:${randomBytes(12).toString('hex')}`, url: null };
    const title = v.text(body?.title, 'Title', { max: 160, required: !linked }) ?? link.title;
    const description = readDescription(body?.description, { required: !linked });
    return { ...link, title, description };
  }

  // Whole seconds, as Codeforces gives them. The database would otherwise round up,
  // and a solve in that same second would look as if it came before.
  const wholeSecond = () => new Date(Math.floor(Date.now() / 1000) * 1000);
  const full = () => `The list can hold at most ${MAX_PROBLEMS} problems`;

  /** The lead's team, with every id given being a member of it. */
  async function leading(user, studentIds) {
    const team = await model.teamLedBy(user.id);
    if (!team) throw forbidden('Only a team lead can do that');
    const members = new Set((await model.activeStudents({ teamId: team.id })).map((m) => m.id));
    if (studentIds.some((id) => !members.has(id))) throw forbidden('Choose members of your own team');
    return team;
  }

  return {
    /* ---------- Faculty ---------- */
    async list() {
      const [problems, assigned, toCheck] = await Promise.all([model.problems(), model.assignments(), proof.waitingTotal()]);
      return {
        xpEach: CODING_XP,
        toCheck,
        problems: problems.map((problem) => {
          const rows = assigned.filter((row) => row.problemId === problem.id);
          return {
            ...shape(problem),
            assigned: rows.length,
            solved: rows.filter((row) => row.status === 'solved').length,
            waiting: rows.filter((row) => row.status === 'waiting').length,
            assignedTo: assignedWords(rows),
          };
        }),
      };
    },

    async detail(problemId) {
      const problem = await problemIn(problemId);
      const rows = await model.assignments({ problemId });
      return {
        problem: shape(problem),
        students: rows.map((row) => ({ id: row.userId, name: row.name, regId: row.regId, status: row.status ?? 'open', due: row.due, solvedAt: row.solvedAt })),
      };
    },

    /** From a link, or written by the faculty: a title and the problem itself. */
    async add(user, body) {
      const problem = readProblem(body);
      if ((await model.countProblems()) >= MAX_PROBLEMS) throw conflict(full());
      try {
        const id = await model.insertProblem(problem, user.id, wholeSecond());
        return shape(await model.problem(id));
      } catch (error) {
        throw isDuplicate(error) ? conflict('That problem is already in your list') : error;
      }
    },

    /**
     * Many problems from a file: `rows` of { row, url, title, description }. Rows that cannot be added are
     * listed with the reason; `dryRun` adds nothing and only says what would happen.
     */
    async upload(user, body) {
      const rows = body?.rows;
      if (!Array.isArray(rows) || !rows.length) throw v.bad('The file has no problems');
      if (rows.length > UPLOAD_MAX) throw v.bad(`Upload at most ${UPLOAD_MAX} problems at a time`);
      const held = await model.problems();
      const keys = new Set(held.map((problem) => problem.problemKey));
      const written = new Set(held.filter((problem) => problem.platform === 'own').map((problem) => titleKey(problem.title)));
      const inFile = new Map(); // key or title -> the row that had it first
      const ready = [];
      const skipped = [];
      for (const given of rows) {
        const row = v.id(given?.row, 'Row');
        try {
          const problem = readProblem(given);
          const own = problem.platform === 'own';
          const mark = own ? `title:${titleKey(problem.title)}` : problem.key;
          if (own ? written.has(titleKey(problem.title)) : keys.has(problem.key)) throw conflict('That problem is already in your list');
          if (inFile.has(mark)) throw conflict(`The same problem as row ${inFile.get(mark)}`);
          if (held.length + ready.length >= MAX_PROBLEMS) throw conflict(full());
          inFile.set(mark, row);
          ready.push({ row, problem });
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          skipped.push({ row, reason: error.message });
        }
      }
      const view = ready.map(({ row, problem }) => ({
        row, title: problem.title, url: problem.url, site: platformName(problem), auto: problem.platform === 'codeforces',
      }));
      if (body.dryRun === true) return { created: 0, ready: view, skipped };
      try {
        await withTransaction(db, async (connection) => {
          const now = wholeSecond();
          // The list shows the newest first, so the last row goes in first and the file's order is kept.
          for (const { problem } of [...ready].reverse()) await model.insertProblem(problem, user.id, now, connection);
        });
      } catch (error) {
        throw isDuplicate(error) ? conflict('Your list changed while adding. Choose the file again.') : error;
      }
      return { created: ready.length, ready: view, skipped };
    },

    /** Changes the title, and the description when one is given. A written problem cannot lose its text. */
    async change(problemId, body) {
      const problem = await problemIn(problemId);
      await model.change(problemId, {
        title: v.text(body?.title, 'Title', { max: 160 }),
        description: body?.description === undefined ? problem.description : readDescription(body.description, { required: problem.platform === 'own' }),
      });
      return shape(await model.problem(problemId));
    },

    /** XP already earned stays. */
    async remove(problemId) {
      if (!(await model.removeProblem(problemId))) throw notFound('Problem');
    },

    async assign(user, problemId, body) {
      await problemIn(problemId);
      const due = day(body?.due);
      let students;
      let via;
      if (body?.to === 'everyone') {
        students = await model.activeStudents();
        via = 'everyone';
      } else if (body?.to === 'year') {
        const year = v.year(body.year);
        if (!year) throw v.bad('Choose a year');
        students = await model.activeStudents({ year });
        via = `year:${year}`;
      } else if (body?.to === 'section') {
        const sectionId = v.id(body.sectionId, 'Section');
        const section = await model.section(sectionId);
        if (!section) throw notFound('Section');
        students = await model.activeStudents({ sectionId });
        via = `section:${sectionLabel(section.year, section.name)}`;
      } else if (body?.to === 'team') {
        const teamId = v.id(body.teamId, 'Team');
        const name = await model.teamName(teamId);
        if (!name) throw notFound('Team');
        students = await model.activeStudents({ teamId });
        via = `team:${name}`;
      } else if (body?.to === 'students') {
        const ids = v.idList(body.studentIds);
        students = await model.activeStudents({ ids });
        if (students.length !== ids.length) throw v.bad('Only active students can be chosen');
        via = 'chosen';
      } else throw v.bad('Choose who gets it');
      if (!students.length) throw v.bad('No students match that choice');
      const added = await withTransaction(db, (connection) => model.assign(connection, problemId, students.map((s) => s.id), user.id, via, due));
      return { added, total: students.length };
    },

    async unassign(problemId, body) {
      await problemIn(problemId);
      const ids = body?.all === true ? null : v.idList(body?.studentIds);
      return { removed: await model.unassign(problemId, ids) };
    },

    /* ---------- Students ---------- */
    mine,

    async connect(user, body) {
      const name = readHandle(body?.handle);
      const holder = await model.handleHolder(name);
      if (holder && holder !== user.id) throw conflict('Another student has connected that name. Ask your faculty.');
      await model.startChallenge(user.id, name, CHALLENGES[randomInt(CHALLENGES.length)], new Date());
      return mine(user);
    },

    /** Looks for the compile error the student was asked to send, which only the account's owner could send. */
    async verify(user) {
      const held = await model.handle(user.id);
      if (!held) throw conflict('Enter your Codeforces name first');
      if (held.verified) return mine(user);
      if (!held.challengeAt || Date.now() - held.challengeAt.getTime() >= CHALLENGE_MS) throw conflict('The 10 minutes are over. Start again.');
      if (Date.now() - (verifiedAt.get(user.id) ?? 0) < VERIFY_EVERY_MS) throw conflict('Wait a few seconds, then press Check again');
      verifiedAt.set(user.id, Date.now());

      const submissions = await codeforces.submissions(held.handle, 20);
      // A minute of slack, in case the two clocks differ.
      const from = held.challengeAt.getTime() - 60_000;
      const sent = submissions.some((s) => s.verdict === 'COMPILATION_ERROR' && s.problem
        && codeforcesKey(s.problem.contestId, s.problem.index) === held.challengeKey && s.creationTimeSeconds * 1000 >= from);
      if (!sent) throw conflict(`No compile error for problem ${held.challengeKey.replace('-', '')} from ${held.handle} yet. Send one, wait for it to be judged, then press Check.`);
      try {
        await model.verify(user.id, held.handle);
      } catch (error) {
        throw isDuplicate(error) ? conflict('Another student has connected that name. Ask your faculty.') : error;
      }
      // Anything already solved shows at once; a failure here is put right by the next check.
      await refresh(user.id).catch(() => {});
      return mine(user);
    },

    async disconnect(user) {
      await model.forgetHandle(user.id);
      return mine(user);
    },

    async check(user) {
      const held = await model.handle(user.id);
      if (!held?.verified) throw conflict('Connect your Codeforces name first');
      if (held.checkedAt && Date.now() - held.checkedAt.getTime() < CHECK_EVERY_MS) throw conflict('Checked a moment ago. Try again in a minute.');
      const earned = await refresh(user.id);
      return { ...(await mine(user)), newlyEarned: earned };
    },

    /* ---------- Team leads ---------- */
    async leadAssign(user, body) {
      const problemId = v.id(body?.problemId, 'Problem');
      const ids = v.idList(body?.studentIds);
      await leading(user, ids);
      await problemIn(problemId);
      await withTransaction(db, (connection) => model.assign(connection, problemId, ids, user.id, 'lead', day(body?.due)));
      return mine(user);
    },

    /** A lead takes back only what leads gave, never what faculty assigned. */
    async leadUnassign(user, body) {
      const problemId = v.id(body?.problemId, 'Problem');
      const ids = v.idList(body?.studentIds);
      await leading(user, ids);
      if (!(await model.unassign(problemId, ids, ['lead', 'topic']))) throw forbidden('Only your faculty can remove that one');
      return mine(user);
    },

    /** The regular look at Codeforces, run on a timer. Returns how many students were checked. */
    async sweep(limit = 300) {
      let done = 0;
      for (const userId of await model.toCheck(limit)) {
        try {
          await refresh(userId);
          done += 1;
        } catch (error) {
          // A name that no longer exists must not stop the rest; an unreachable site stops this round.
          if (error.code === 'no_handle') await model.checked(userId, new Date());
          else break;
        }
      }
      return done;
    },

    /** The faculty's list in short, for picking problems in a team topic. */
    bank: async () => (await model.problems()).map(shape),
    shape,
  };
}
