// The exam: starting, saving, watching for leaving, submitting and showing the result.
import { HttpError } from '../../lib/httpError.js';
import { withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { proctorSite, effective, photoSettings } from '../proctoring/config.js';
import { examOptions } from '../quizzes/options.js';
import { emptyState, readState } from './answers.js';
import { deadlineOf, endReason, GRACE_MS, statusOf, unlockAt } from './clock.js';
import { grade, isCorrect } from './grade.js';
import { buildPaper } from './paper.js';
import { dayOf } from '../rewards/rules.js';

export const MAX_VIOLATIONS = 3;
export const XP_PER_MARK = 15;
const LEAVES = ['tab', 'window'];
// A tab switch often fires two browser events; they are one leaving.
const SAME_LEAVE_MS = 3000;

const noQuiz = () => new HttpError(404, 'not_found', 'Quiz not found');
const noAttempt = () => new HttpError(404, 'not_found', 'Attempt not found');
const conflict = (code, message, details) => new HttpError(409, code, message, { details });

const watched = (quiz) => quiz.proctored !== 'off';
const allowed = (quiz) => quiz.maxAttempts + quiz.extra;
const percent = (score, total) => (total ? Math.round((score / total) * 100) : 0);

/** Can a new attempt be started? */
const canStart = (quiz, used, now) => !quiz.deletedAt && quiz.inAudience && statusOf(quiz, now) === 'live' && used < allowed(quiz);

/**
 * The report shows right answers, so it waits until the student cannot use them:
 * no attempts left, or the quiz is closed.
 */
function reportState(quiz, used, now) {
  if (!quiz.allowReport || quiz.deletedAt) return 'off';
  return used < allowed(quiz) && statusOf(quiz, now) !== 'closed' ? 'later' : 'ready';
}

export function attemptsService({ db, model, photos, timeZone = 'Asia/Kolkata' }) {
  /** Marks and stores a finished attempt. The attempt row is locked by the caller. */
  async function finish(connection, attempt, quiz, reason, at) {
    const questions = new Map((await model.questions(quiz.id, connection)).map((question) => [question.id, question]));
    const { score, total } = grade(attempt.paper, attempt.state.answers, questions);
    const before = (await model.attemptsOf(attempt.userId, quiz.id, connection))
      .filter((other) => other.id !== attempt.id && other.submittedAt)
      .reduce((best, other) => Math.max(best, other.score ?? 0), 0);
    Object.assign(attempt, { submittedAt: new Date(at), reason, score, total });
    await model.close(connection, attempt);
    await model.markBest(connection, quiz.id, attempt.userId);
    // The day the student sat the paper, even if it is closed for them later.
    await model.active(connection, attempt.userId, dayOf(attempt.startedAt, timeZone));
    // A retake earns only the improvement.
    if (score > before) await model.addXp(connection, attempt.userId, (score - before) * XP_PER_MARK);
  }

  /** Time is up (plus a short grace for a slow network): close with what was saved. */
  async function expire(connection, attempt, quiz, now) {
    if (attempt.submittedAt) return;
    const deadline = deadlineOf(attempt, quiz);
    if (now > deadline + GRACE_MS) await finish(connection, attempt, quiz, endReason(attempt, quiz), deadline);
  }

  async function violate(connection, attempt, quiz, type, now) {
    attempt.violations += 1;
    await model.event(connection, attempt.id, type, new Date(now));
    if (attempt.violations >= MAX_VIOLATIONS) await finish(connection, attempt, quiz, 'violations', Math.min(now, deadlineOf(attempt, quiz)));
  }

  /**
   * Notes that the page was heard from. A silence longer than the away limit counts as leaving,
   * unless that leaving was already counted as a tab or window switch.
   * `back` is true when the page says it is in front.
   */
  async function heard(connection, attempt, quiz, now, back) {
    if (attempt.submittedAt) return;
    const srv = attempt.state.srv ?? {};
    attempt.state.srv = srv;
    const gap = now - attempt.lastSeenAt.getTime();
    attempt.lastSeenAt = new Date(now);
    if (watched(quiz)) {
      const { awayLimitSec } = await examOptions(connection);
      if (gap > awayLimitSec * 1000) {
        const counted = srv.excused;
        srv.excused = false;
        if (!counted) await violate(connection, attempt, quiz, 'away', now);
      } else if (back && now - (srv.lastLeave ?? 0) > SAME_LEAVE_MS) {
        srv.excused = false;
      }
    }
    if (!attempt.submittedAt) await model.keep(connection, attempt);
  }

  /** Runs `work` while holding the student's own attempt, after closing it if its time is up. */
  const holding = (userId, attemptId, work) =>
    withTransaction(db, async (connection) => {
      const attempt = await model.lockAttempt(connection, attemptId);
      if (!attempt || attempt.userId !== userId) throw noAttempt();
      const quiz = await model.quizFor(userId, attempt.testId, connection);
      const now = Date.now();
      await expire(connection, attempt, quiz, now);
      return work(connection, attempt, quiz, now);
    });

  /** Attempts left behind are closed the next time anyone looks. */
  async function settle(userId) {
    for (const id of await model.openIds(userId)) await holding(userId, id, () => null);
  }

  /** What the exam page needs to keep its clock and counters honest. */
  const tick = (attempt, quiz, now) =>
    attempt.submittedAt
      ? { status: 'submitted', id: attempt.id, reason: attempt.reason }
      : {
          status: 'open',
          id: attempt.id,
          remainingMs: Math.max(0, deadlineOf(attempt, quiz) - now),
          unlocksInMs: Math.max(0, unlockAt(attempt, quiz) - now),
          violations: attempt.violations,
          rev: attempt.state.rev,
        };

  async function result(connection, attempt, quiz, now) {
    const all = await model.attemptsOf(attempt.userId, quiz.id, connection);
    const done = all.filter((item) => item.submittedAt);
    const earlier = done.filter((item) => item.attemptNo < attempt.attemptNo).reduce((best, item) => Math.max(best, item.score), 0);
    const best = done.reduce((top, item) => Math.max(top, item.score), 0);
    return {
      id: attempt.id,
      quiz: { id: quiz.id, title: quiz.title, subject: quiz.subject },
      attemptNo: attempt.attemptNo,
      reason: attempt.reason,
      score: attempt.score,
      total: attempt.total,
      percent: percent(attempt.score, attempt.total),
      best,
      submittedAt: attempt.submittedAt,
      timeTakenSec: Math.max(0, Math.round((attempt.submittedAt - attempt.startedAt) / 1000)),
      violations: attempt.violations,
      watched: watched(quiz),
      xpEarned: Math.max(0, attempt.score - earlier) * XP_PER_MARK,
      attemptsLeft: Math.max(0, allowed(quiz) - all.length),
      canRetake: canStart(quiz, all.length, now),
      report: reportState(quiz, all.length, now),
    };
  }

  /** One quiz as the student's list shows it, or null when they should no longer see it. */
  function card(quiz, attempts, now) {
    const open = attempts.find((attempt) => !attempt.submittedAt);
    const done = attempts.filter((attempt) => attempt.submittedAt);
    const status = statusOf(quiz, now);
    // Deleted or taken back to draft: only an attempt already in progress stays.
    if (!open && (quiz.deletedAt || status === 'draft')) return null;
    const group = open ? 'todo' : done.length ? 'done' : status === 'live' ? 'todo' : status === 'upcoming' ? 'upcoming' : 'missed';
    const best = done.reduce((top, item) => (!top || item.score > top.score ? item : top), null);
    const last = done.at(-1);
    const marks = Math.min(quiz.perStudent || quiz.questionCount, quiz.questionCount);
    return {
      id: quiz.id,
      title: quiz.title,
      subject: quiz.subject,
      group,
      status: status === 'draft' ? 'closed' : status,
      ranking: quiz.showLeaderboard && status === 'closed' && !quiz.deletedAt,
      opensAt: quiz.opensAt,
      closesAt: quiz.closesAt,
      durationMin: quiz.durationSec / 60,
      minSubmitMin: quiz.minSubmitSec / 60,
      questions: marks,
      marks,
      proctored: quiz.proctored,
      attemptsUsed: attempts.length,
      attemptsAllowed: allowed(quiz),
      activeAttemptId: open?.id ?? null,
      activeEndsInMs: open ? Math.max(0, deadlineOf(open, quiz) - now) : null,
      canStart: !open && canStart(quiz, attempts.length, now),
      best: best && { attemptId: best.id, score: best.score, total: best.total, percent: percent(best.score, best.total) },
      lastAttemptId: last?.id ?? null,
      lastSubmittedAt: last?.submittedAt ?? null,
      report: reportState(quiz, attempts.length, now),
    };
  }

  const when = (value, none) => (value ? new Date(value).getTime() : none);
  const ORDER = {
    // Resume first, then whatever closes soonest.
    todo: (a, b) => Boolean(b.activeAttemptId) - Boolean(a.activeAttemptId) || when(a.closesAt, 8.6e15) - when(b.closesAt, 8.6e15),
    upcoming: (a, b) => when(a.opensAt, 0) - when(b.opensAt, 0),
    done: (a, b) => when(b.lastSubmittedAt, 0) - when(a.lastSubmittedAt, 0),
    missed: (a, b) => when(b.closesAt, 0) - when(a.closesAt, 0),
  };

  async function oneCard(userId, quizId) {
    const quiz = await model.quizFor(userId, quizId);
    if (!quiz) throw noQuiz();
    const attempts = await model.attemptsOf(userId, quizId);
    if (!quiz.inAudience && !attempts.length) throw noQuiz();
    const made = card(quiz, attempts, Date.now());
    if (!made) throw noQuiz();
    return made;
  }

  return {
    holding,
    settle,

    /** Before faculty read results: closes anyone whose time ran out while they were away. */
    async settleExpired(quizId = null) {
      for (const { id, userId } of await model.expired(quizId, new Date(Date.now() - GRACE_MS))) await holding(userId, id, () => null);
    },

    async list(user) {
      await settle(user.id);
      const now = Date.now();
      const quizzes = await model.quizzesFor(user.id);
      const byQuiz = Map.groupBy(await model.attemptsOf(user.id), (attempt) => attempt.testId);
      const items = quizzes.map((quiz) => card(quiz, byQuiz.get(quiz.id) ?? [], now)).filter(Boolean);
      const counts = { all: items.length, todo: 0, upcoming: 0, done: 0, missed: 0 };
      for (const item of items) counts[item.group] += 1;
      const rank = Object.keys(ORDER);
      items.sort((a, b) => rank.indexOf(a.group) - rank.indexOf(b.group) || ORDER[a.group](a, b) || b.id - a.id);
      return { items, counts, serverNow: new Date(now) };
    },

    /** The start screen. */
    async details(user, quizId) {
      await settle(user.id);
      const quiz = await oneCard(user.id, quizId);
      const { awayLimitSec } = await examOptions(db);
      const row = await model.quizFor(user.id, quizId);
      const proctor = effective(row.proctored, row.proctorCustom, await proctorSite(db));
      const photoDays = proctor?.photos ? (await photoSettings(db)).days : null;
      return { ...quiz, rules: { maxViolations: MAX_VIOLATIONS, awayLimitSec }, proctor, photoDays, serverNow: new Date() };
    },

    async start(user, quizId, body) {
      await settle(user.id);
      return withTransaction(db, async (connection) => {
        await model.lockForStart(connection, quizId, user.id);
        const quiz = await model.quizFor(user.id, quizId, connection);
        if (!quiz) throw noQuiz();
        const attempts = await model.attemptsOf(user.id, quizId, connection);
        const open = attempts.find((attempt) => !attempt.submittedAt);
        if (open) return { attemptId: open.id, resumed: true };
        const now = Date.now();
        const status = statusOf(quiz, now);
        if (quiz.deletedAt || status === 'draft' || !quiz.inAudience) throw noQuiz();
        if (status === 'upcoming') throw conflict('not_open', 'This quiz has not opened yet');
        if (status === 'closed') throw conflict('not_open', 'This quiz is closed');
        if (attempts.length >= allowed(quiz)) throw conflict('no_attempts', 'You have no attempts left');
        if (body?.consent !== true) throw v.bad('Tick the box to agree to the rules first');
        const proctor = effective(quiz.proctored, quiz.proctorCustom, await proctorSite(connection));
        if (proctor?.cameraRequired && body.camera !== true) throw v.bad('This quiz needs your camera. Allow it, then begin.');
        const questions = await model.questions(quizId, connection);
        if (!questions.length) throw conflict('not_open', 'This quiz has no questions yet');
        const attemptNo = (attempts.at(-1)?.attemptNo ?? 0) + 1;
        const paper = buildPaper(questions, quiz, `${quizId}:${user.id}:${attemptNo}`);
        // Not recorded when the camera is switched off: its absence is then nobody\u2019s doing.
        const camOk = proctor?.camera ? body.camera === true : null;
        const attemptId = await model.insert(connection, { quizId, userId: user.id, attemptNo, paper, state: emptyState(), camOk, now: new Date(now) });
        return { attemptId, resumed: false };
      });
    },

    /** The paper while the attempt is open; the result once it is not. No answers either way. */
    get: (user, attemptId) =>
      holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        await heard(connection, attempt, quiz, now, true);
        if (attempt.submittedAt) return { status: 'submitted', result: await result(connection, attempt, quiz, now) };
        const questions = new Map((await model.questions(quiz.id, connection)).map((question) => [question.id, question]));
        const { awayLimitSec, pingSec } = await examOptions(connection);
        const { answers, flags, visited, at, rev } = attempt.state;
        const proctor = effective(quiz.proctored, quiz.proctorCustom, await proctorSite(connection));
        return {
          ...tick(attempt, quiz, now),
          attemptNo: attempt.attemptNo,
          quiz: { id: quiz.id, title: quiz.title, subject: quiz.subject, proctored: quiz.proctored, durationMin: quiz.durationSec / 60 },
          rules: { maxViolations: MAX_VIOLATIONS, awayLimitSec, pingSec },
          proctor,
          photosTaken: proctor?.photos ? await photos.photoCount(connection, attempt.id) : 0,
          // Built field by field, so an answer can never slip through.
          questions: attempt.paper.map((item) => {
            const question = questions.get(item.q);
            return {
              id: question.id,
              kind: question.kind,
              body: question.body,
              options: item.o ? item.o.map((index) => ({ i: index, text: question.options[index] })) : null,
            };
          }),
          state: { answers, flags, visited, at, rev },
        };
      }),

    save: (user, attemptId, body) =>
      holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        if (attempt.submittedAt) return tick(attempt, quiz, now);
        const next = readState(body, attempt.paper);
        // An older save arriving late must not undo a newer one.
        const stale = next.rev < attempt.state.rev;
        if (!stale) Object.assign(attempt.state, next);
        await heard(connection, attempt, quiz, now, false);
        return { ...tick(attempt, quiz, now), stale };
      }),

    ping: (user, attemptId) =>
      holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        await heard(connection, attempt, quiz, now, true);
        return tick(attempt, quiz, now);
      }),

    violation: (user, attemptId, body) =>
      holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        if (!LEAVES.includes(body?.type) && body?.type !== 'fullscreen') throw v.bad('Unknown warning');
        // Leaving fullscreen counts only where the quiz is strict about it.
        const strict = effective(quiz.proctored, quiz.proctorCustom, await proctorSite(connection))?.fullscreen === 'strict';
        if (attempt.submittedAt || !watched(quiz) || (body.type === 'fullscreen' && !strict)) return tick(attempt, quiz, now);
        const srv = attempt.state.srv ?? {};
        attempt.state.srv = srv;
        if (now - (srv.lastLeave ?? 0) > SAME_LEAVE_MS) {
          srv.lastLeave = now;
          srv.excused = true;
          attempt.lastSeenAt = new Date(now);
          await violate(connection, attempt, quiz, body.type, now);
          if (!attempt.submittedAt) await model.keep(connection, attempt);
        }
        return tick(attempt, quiz, now);
      }),

    /** Safe to call twice: the second call returns the same result and awards nothing. */
    submit: (user, attemptId, body) =>
      holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        if (!attempt.submittedAt) {
          const deadline = deadlineOf(attempt, quiz);
          const timeUp = now >= deadline - 2000;
          const unlock = unlockAt(attempt, quiz);
          if (!timeUp && now < unlock) {
            throw conflict('submit_locked', `Submit unlocks in ${Math.ceil((unlock - now) / 1000)} seconds`, { unlocksInMs: unlock - now });
          }
          if (body?.answers !== undefined) {
            const last = readState(body, attempt.paper);
            if (last.rev >= attempt.state.rev) Object.assign(attempt.state, last);
          }
          await finish(connection, attempt, quiz, timeUp ? endReason(attempt, quiz) : 'submitted', Math.min(now, deadline));
        }
        return { status: 'submitted', result: await result(connection, attempt, quiz, now) };
      }),

    /** Right answers and explanations, only when the faculty allows it and it cannot help a retake. */
    report: (user, attemptId) =>
      holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        if (!attempt.submittedAt) throw conflict('open', 'Submit the quiz first');
        const summary = await result(connection, attempt, quiz, now);
        if (summary.report === 'off') throw new HttpError(403, 'forbidden', 'The report is not available for this quiz');
        if (summary.report === 'later') throw conflict('later', 'The report opens after your last attempt, or when the quiz closes');
        const questions = new Map((await model.questions(quiz.id, connection)).map((question) => [question.id, question]));
        const items = attempt.paper.map((item, index) => {
          const question = questions.get(item.q);
          const given = attempt.state.answers[item.q];
          const text = (value) => (value === undefined ? null : question.kind === 'typed' ? value : question.options[value]);
          return {
            number: index + 1,
            question: question.body,
            yourAnswer: text(given),
            rightAnswer: question.kind === 'typed' ? question.accepted.join(' / ') : question.options[question.answerIdx],
            correct: isCorrect(question, given),
            explanation: question.explanation,
          };
        });
        return {
          result: summary,
          student: { regId: user.reg_id, name: user.name },
          // Missed questions first.
          items: [...items.filter((item) => !item.correct), ...items.filter((item) => item.correct)],
        };
      }),
  };
}
