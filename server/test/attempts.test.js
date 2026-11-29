import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { grade, typedMatches } from '../src/modules/attempts/grade.js';
import { buildPaper } from '../src/modules/attempts/paper.js';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let faculty;
let riya;
let arjun;
let outsider;
let subjectId;
const ids = {};

const put = (agent, path, body) => agent.put(path).set('X-Quiz-App', '1').send(body);
const patch = (agent, path, body) => agent.patch(path).set('X-Quiz-App', '1').send(body);
const del = (agent, path) => agent.delete(path).set('X-Quiz-App', '1');

// Distinctive text, so a leak is easy to spot in any response.
const SECRET_TYPED = 'zebrafinch';
const EXPLAIN = 'Because the bucket comes from the key';
const BANK = [
  { kind: 'mcq', body: 'Constant average lookup?', options: ['Array', 'Hash table', 'List'], answerIdx: 1, explanation: EXPLAIN },
  { kind: 'tf', body: 'A max-heap keeps the largest key at the root', answerIdx: 0 },
  { kind: 'typed', body: 'Name the secret bird', accepted: [SECRET_TYPED] },
];
const RIGHT = { mcq: 1, tf: 0, typed: ` ${SECRET_TYPED.toUpperCase()}. ` };

/** A published quiz with the three questions. */
async function published(settings = {}, bank = BANK) {
  const made = await post(faculty, '/api/quizzes', { subjectId, title: 'Exam quiz', questionTypes: ['mcq', 'tf', 'typed'], ...settings });
  assert.equal(made.status, 201, made.text);
  for (const question of bank) assert.equal((await post(faculty, `/api/quizzes/${made.body.id}/questions`, question)).status, 201);
  const live = await post(faculty, `/api/quizzes/${made.body.id}/publish`);
  assert.equal(live.status, 200, live.text);
  return made.body.id;
}

const start = (agent, quizId, body = { consent: true }) => post(agent, `/api/my-quizzes/${quizId}/start`, body);
async function begin(agent, quizId) {
  const res = await start(agent, quizId);
  assert.equal(res.status, 200, res.text);
  const exam = (await agent.get(`/api/attempts/${res.body.attemptId}`)).body;
  assert.equal(exam.status, 'open');
  return exam;
}
const answersFor = (exam, which = ['mcq', 'tf', 'typed']) =>
  Object.fromEntries(exam.questions.filter((q) => which.includes(q.kind)).map((q) => [q.id, RIGHT[q.kind]]));
const save = (agent, exam, extra) => put(agent, `/api/attempts/${exam.id}/state`, { answers: {}, flags: [], visited: [], at: 0, rev: 1, ...extra });
const submit = (agent, exam, body = {}) => post(agent, `/api/attempts/${exam.id}/submit`, body);

/** Moves an attempt's clock back, as if `seconds` had passed. */
const age = (id, seconds) =>
  db.execute('UPDATE test_attempts SET started_at = started_at - INTERVAL ? SECOND, last_seen_at = last_seen_at - INTERVAL ? SECOND WHERE id = ?', [seconds, seconds, id]);
const silent = (id, seconds) => db.execute('UPDATE test_attempts SET last_seen_at = last_seen_at - INTERVAL ? SECOND WHERE id = ?', [seconds, id]);
/** Lets the next warning be counted without waiting three seconds. */
const forgetLeave = (id) => db.execute("UPDATE test_attempts SET state = JSON_SET(state, '$.srv.lastLeave', 0) WHERE id = ?", [id]);
const row = async (id) => (await db.execute('SELECT * FROM test_attempts WHERE id = ?', [id]))[0][0];
const xp = async (userId) => (await db.execute('SELECT xp FROM user_xp WHERE user_id = ?', [userId]))[0][0]?.xp ?? 0;
const mine = async (agent, quizId) => (await agent.get('/api/my-quizzes')).body.items.find((item) => item.id === quizId);

before(async () => {
  ({ app, db } = await setup('quiz_attempts_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  ids.riya = await addUser(db, { regId: 'STU001' });
  ids.arjun = await addUser(db, { regId: 'STU002' });
  ids.outsider = await addUser(db, { regId: 'STU003' });
  await db.execute('UPDATE users SET year = 2 WHERE id IN (?, ?)', [ids.riya, ids.arjun]);
  await db.execute('UPDATE users SET year = 3 WHERE id = ?', [ids.outsider]);
  faculty = await signedIn(app, 'FAC001');
  riya = await signedIn(app, 'STU001');
  arjun = await signedIn(app, 'STU002');
  outsider = await signedIn(app, 'STU003');
  subjectId = (await post(faculty, '/api/subjects', { name: 'Data Structures' })).body.id;
});
after(() => db.end());

describe('marking', () => {
  test('typed answers ignore case, spaces and a final dot; numbers compare by value', () => {
    assert.ok(typedMatches('  Binary   SEARCH. ', ['binary search'], false));
    assert.ok(!typedMatches('Binary search', ['binary search'], true));
    assert.ok(typedMatches('3.50', ['3.5'], false));
    assert.ok(typedMatches('+7', ['7.0'], false));
    assert.ok(typedMatches('7.', ['7'], false));
    assert.ok(!typedMatches('3.5.1', ['3.5'], false));
    assert.ok(!typedMatches('12345678901234567890', ['12345678901234567891'], false));
    assert.ok(!typedMatches('   ', ['x'], false));
  });

  test('unanswered questions score nothing', () => {
    const questions = new Map([[1, { kind: 'mcq', answerIdx: 0 }], [2, { kind: 'tf', answerIdx: 1 }]]);
    assert.deepEqual(grade([{ q: 1 }, { q: 2 }], { 1: 0 }, questions), { score: 1, total: 2 });
  });

  test('a paper is the same for the same seed and holds no answers', () => {
    const questions = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, kind: 'mcq', options: ['a', 'b', 'c', 'd'], answerIdx: 2 }));
    const quiz = { perStudent: 5, shuffleQuestions: true, shuffleOptions: true };
    const first = buildPaper(questions, quiz, '1:2:1');
    assert.deepEqual(buildPaper(questions, quiz, '1:2:1'), first);
    assert.notDeepEqual(buildPaper(questions, quiz, '1:3:1'), first);
    assert.equal(first.length, 5);
    assert.deepEqual(Object.keys(first[0]), ['q', 'k', 'o']);
    const ordered = buildPaper(questions, { ...quiz, shuffleQuestions: false, shuffleOptions: false }, '1:2:1');
    assert.deepEqual(ordered.map((item) => item.q), ordered.map((item) => item.q).toSorted((a, b) => a - b));
    assert.deepEqual(ordered[0].o, [0, 1, 2, 3]);
  });
});

describe('who may take what', () => {
  test('faculty and signed-out callers are refused', async () => {
    assert.equal((await faculty.get('/api/my-quizzes')).status, 403);
    assert.equal((await request(app).get('/api/my-quizzes')).status, 401);
    assert.equal((await request(app).get('/api/attempts/1')).status, 401);
  });

  test('drafts and quizzes for other students are invisible', async () => {
    const draft = (await post(faculty, '/api/quizzes', { subjectId, title: 'Still a draft' })).body.id;
    const year2 = await published({ targetYear: 2 });
    const chosen = await published({ visibility: 'selected', studentIds: [ids.riya] });
    assert.equal(await mine(riya, draft), undefined);
    assert.equal(await mine(outsider, year2), undefined);
    assert.equal(await mine(arjun, chosen), undefined);
    assert.ok(await mine(riya, chosen));
    for (const res of [await outsider.get(`/api/my-quizzes/${year2}`), await start(outsider, year2), await start(arjun, chosen), await start(riya, draft)]) {
      assert.equal(res.status, 404, res.text);
    }
  });

  test('another student cannot touch my attempt', async () => {
    const quizId = await published();
    const exam = await begin(riya, quizId);
    for (const res of [
      await arjun.get(`/api/attempts/${exam.id}`), await save(arjun, exam, {}), await post(arjun, `/api/attempts/${exam.id}/ping`),
      await post(arjun, `/api/attempts/${exam.id}/violation`, { type: 'tab' }), await submit(arjun, exam), await arjun.get(`/api/attempts/${exam.id}/report`),
    ]) assert.equal(res.status, 404, res.text);
    assert.equal((await row(exam.id)).submitted_at, null);
  });

  test('upcoming and closed quizzes cannot be started', async () => {
    const later = await published({ opensAt: new Date(Date.now() + 86_400_000).toISOString() });
    assert.equal((await mine(riya, later)).group, 'upcoming');
    assert.equal((await start(riya, later)).body.error, 'not_open');
    const shut = await published();
    await post(faculty, `/api/quizzes/${shut}/close`);
    assert.equal((await mine(riya, shut)).group, 'missed');
    assert.equal((await start(riya, shut)).body.error, 'not_open');
  });

  test('starting needs consent, and two starts make one attempt', async () => {
    const quizId = await published();
    assert.equal((await start(riya, quizId, {})).status, 400);
    const both = await Promise.all([start(riya, quizId), start(riya, quizId)]);
    assert.equal(both[0].body.attemptId, both[1].body.attemptId, both.map((r) => r.text).join(' '));
    const [[{ n }]] = await db.execute('SELECT COUNT(*) AS n FROM test_attempts WHERE test_id = ?', [quizId]);
    assert.equal(n, 1);
  });
});

describe('the exam', () => {
  test('the paper never carries an answer or an explanation', async () => {
    const quizId = await published({ shuffleOptions: true, allowReport: true });
    const started = await start(riya, quizId);
    const responses = [
      await riya.get(`/api/my-quizzes`), await riya.get(`/api/my-quizzes/${quizId}`),
      await riya.get(`/api/attempts/${started.body.attemptId}`), await post(riya, `/api/attempts/${started.body.attemptId}/ping`),
      await riya.get(`/api/attempts/${started.body.attemptId}/report`),
    ];
    for (const res of responses) {
      assert.doesNotMatch(res.text, /answerIdx|answer_idx|accepted|matchCase|rightAnswer/);
      assert.ok(!res.text.toLowerCase().includes(SECRET_TYPED), res.text);
      assert.ok(!res.text.includes(EXPLAIN), res.text);
    }
    assert.equal(responses.at(-1).status, 409);
  });

  test('saving survives a reload, and an older save cannot undo a newer one', async () => {
    const quizId = await published();
    const exam = await begin(riya, quizId);
    const [first] = exam.questions;
    const saved = await save(riya, exam, { answers: answersFor(exam), flags: [first.id], visited: [first.id], at: 2, rev: 5 });
    assert.equal(saved.status, 200, saved.text);
    assert.equal(saved.body.stale, false);
    const again = (await riya.get(`/api/attempts/${exam.id}`)).body;
    assert.deepEqual(again.state, { answers: answersFor(exam), flags: [first.id], visited: [first.id], at: 2, rev: 5 });
    assert.deepEqual(again.questions, exam.questions);
    assert.equal((await save(riya, exam, { answers: {}, rev: 4 })).body.stale, true);
    assert.deepEqual((await riya.get(`/api/attempts/${exam.id}`)).body.state.answers, answersFor(exam));
  });

  test('tampered answers are refused', async () => {
    const quizId = await published();
    const exam = await begin(riya, quizId);
    const byKind = Object.fromEntries(exam.questions.map((q) => [q.kind, q.id]));
    const wrong = [
      { answers: { 999999: 0 } }, { answers: { [byKind.mcq]: 3 } }, { answers: { [byKind.mcq]: '1' } }, { answers: { [byKind.mcq]: -1 } },
      { answers: { [byKind.tf]: 2 } }, { answers: { [byKind.typed]: 'x'.repeat(301) } }, { answers: { [byKind.typed]: 5 } },
      { answers: [1] }, { flags: [999999] }, { visited: 'all' },
    ];
    for (const extra of wrong) assert.equal((await save(riya, exam, extra)).status, 400, JSON.stringify(extra));
    // Score and time sent by the browser are ignored.
    await save(riya, exam, { score: 3, startedAt: new Date().toISOString(), violations: -5 });
    const done = (await submit(riya, exam, { score: 3, total: 1 })).body.result;
    assert.deepEqual([done.score, done.total], [0, 3]);
  });

  test('grading uses the saved choices, even with shuffled options', async () => {
    const quizId = await published({ shuffleOptions: true });
    const exam = await begin(riya, quizId);
    const done = (await submit(riya, exam, { answers: answersFor(exam), rev: 1 })).body.result;
    assert.deepEqual([done.score, done.total, done.percent, done.reason], [3, 3, 100, 'submitted']);
  });

  test('each student gets the chosen number of questions', async () => {
    const quizId = await published({ questionsPerStudent: 2 });
    const exam = await begin(riya, quizId);
    assert.equal(exam.questions.length, 2);
    assert.equal((await mine(riya, quizId)).questions, 2);
  });

  test('submit is locked for the first minutes', async () => {
    const quizId = await published({ durationMin: 30, minSubmitMin: 10 });
    const exam = await begin(riya, quizId);
    assert.ok(exam.unlocksInMs > 590_000);
    const early = await submit(riya, exam);
    assert.equal(early.status, 409);
    assert.equal(early.body.error, 'submit_locked');
    assert.ok(early.body.unlocksInMs > 0);
    await age(exam.id, 601);
    assert.equal((await submit(riya, exam)).status, 200);
  });

  test('submitting twice at once gives one result and awards points once', async () => {
    const quizId = await published();
    const exam = await begin(arjun, quizId);
    const before = await xp(ids.arjun);
    await save(arjun, exam, { answers: answersFor(exam) });
    const both = await Promise.all([submit(arjun, exam), submit(arjun, exam)]);
    assert.deepEqual(both.map((r) => r.status), [200, 200], both.map((r) => r.text).join(' '));
    assert.equal(both[0].body.result.score, 3);
    assert.equal(both[1].body.result.score, 3);
    assert.equal((await xp(ids.arjun)) - before, 45);
  });

  test('attempts are limited, the best counts, and a retake earns only the improvement', async () => {
    const quizId = await published({ maxAttempts: 2 });
    const before = await xp(ids.riya);
    const first = await begin(riya, quizId);
    const one = (await submit(riya, first, { answers: answersFor(first, ['mcq', 'tf']), rev: 1 })).body.result;
    assert.deepEqual([one.score, one.xpEarned, one.attemptsLeft, one.canRetake], [2, 30, 1, true]);
    const second = await begin(riya, quizId);
    assert.notEqual(second.id, first.id);
    const two = (await submit(riya, second, { answers: answersFor(second), rev: 1 })).body.result;
    assert.deepEqual([two.score, two.xpEarned, two.attemptsLeft, two.canRetake], [3, 15, 0, false]);
    assert.equal((await xp(ids.riya)) - before, 45);
    assert.equal((await start(riya, quizId)).body.error, 'no_attempts');
    assert.deepEqual([(await row(first.id)).counted, (await row(second.id)).counted], [0, 1]);
    const card = await mine(riya, quizId);
    assert.deepEqual([card.group, card.best.score, card.attemptsUsed, card.canStart], ['done', 3, 2, false]);

    // An extra attempt from the faculty opens it again.
    await db.execute('INSERT INTO test_attempt_grants (test_id, user_id, extra) VALUES (?, ?, 1)', [quizId, ids.riya]);
    assert.equal((await start(riya, quizId)).status, 200);
  });
});

describe('the clock', () => {
  test('a save within the grace is kept; one after it is not counted', async () => {
    const quizId = await published({ durationMin: 1 });
    const late = await begin(riya, quizId);
    await age(late.id, 63);
    const inGrace = await save(riya, late, { answers: answersFor(late, ['mcq']) });
    assert.deepEqual([inGrace.body.status, inGrace.body.remainingMs], ['open', 0]);
    await age(late.id, 10);
    const tooLate = await save(riya, late, { answers: answersFor(late), rev: 2 });
    assert.equal(tooLate.body.status, 'submitted');
    const done = (await riya.get(`/api/attempts/${late.id}`)).body.result;
    assert.deepEqual([done.score, done.reason], [1, 'time']);
    assert.equal(done.timeTakenSec, 60);
  });

  test('an abandoned attempt is closed the next time anyone reads it', async () => {
    const quizId = await published({ durationMin: 1 });
    const exam = await begin(riya, quizId);
    await age(exam.id, 3600);
    assert.equal((await mine(riya, quizId)).group, 'done');
    const stored = await row(exam.id);
    assert.deepEqual([stored.reason, stored.score], ['time', 0]);
  });

  test('closing the quiz ends attempts in progress', async () => {
    const quizId = await published();
    const exam = await begin(riya, quizId);
    await save(riya, exam, { answers: answersFor(exam) });
    await age(exam.id, 30);
    await db.execute('UPDATE test_attempts SET last_seen_at = UTC_TIMESTAMP(3) WHERE id = ?', [exam.id]);
    await post(faculty, `/api/quizzes/${quizId}/close`);
    await db.execute('UPDATE tests SET closes_at = closes_at - INTERVAL 10 SECOND WHERE id = ?', [quizId]);
    const ping = await post(riya, `/api/attempts/${exam.id}/ping`);
    assert.deepEqual([ping.body.status, ping.body.reason], ['submitted', 'closed']);
    assert.equal((await row(exam.id)).score, 3);
  });

  test('deleting a quiz lets an attempt in progress finish', async () => {
    const quizId = await published();
    const exam = await begin(riya, quizId);
    assert.equal((await del(faculty, `/api/quizzes/${quizId}`)).status, 204);
    assert.equal((await mine(riya, quizId)).activeAttemptId, exam.id);
    assert.equal((await mine(arjun, quizId)), undefined);
    assert.equal((await start(arjun, quizId)).status, 404);
    assert.equal((await submit(riya, exam)).status, 200);
    assert.equal(await mine(riya, quizId), undefined);
  });
});

describe('leaving the exam', () => {
  const warn = (agent, exam, type = 'tab') => post(agent, `/api/attempts/${exam.id}/violation`, { type });

  test('three warnings submit the paper', async () => {
    const quizId = await published({ proctored: 'warnings' });
    const exam = await begin(riya, quizId);
    await save(riya, exam, { answers: answersFor(exam, ['mcq']) });
    assert.equal((await warn(riya, exam)).body.violations, 1);
    // The same leaving reported twice counts once.
    assert.equal((await warn(riya, exam, 'window')).body.violations, 1);
    await forgetLeave(exam.id);
    assert.equal((await warn(riya, exam)).body.violations, 2);
    await forgetLeave(exam.id);
    const third = await warn(riya, exam);
    assert.deepEqual([third.body.status, third.body.reason], ['submitted', 'violations']);
    assert.deepEqual([(await row(exam.id)).score, (await row(exam.id)).violations], [1, 3]);
    const [[{ n }]] = await db.execute('SELECT COUNT(*) AS n FROM proctor_events WHERE attempt_id = ?', [exam.id]);
    assert.equal(n, 3);
    assert.equal((await warn(riya, exam)).body.status, 'submitted');
  });

  test('silence longer than the away limit is one warning, not two for one leaving', async () => {
    const quizId = await published({ proctored: 'full', proctorCustom: { cameraRequired: false } });
    const exam = await begin(riya, quizId);
    const ping = async () => (await post(riya, `/api/attempts/${exam.id}/ping`)).body;
    await silent(exam.id, 10);
    assert.equal((await ping()).violations, 0);
    await silent(exam.id, 20);
    assert.equal((await ping()).violations, 1);
    // Switched tab (counted), then away for a long time: still that one leaving.
    await forgetLeave(exam.id);
    await warn(riya, exam);
    await silent(exam.id, 60);
    assert.equal((await ping()).violations, 2);
    // A save cannot hide a silence.
    await silent(exam.id, 20);
    const saved = await save(riya, exam, {});
    assert.equal(saved.body.status, 'submitted');
  });

  test('nothing is counted when proctoring is off', async () => {
    const quizId = await published({ proctored: 'off' });
    const exam = await begin(riya, quizId);
    assert.equal((await warn(riya, exam)).body.violations, 0);
    await silent(exam.id, 120);
    assert.equal((await post(riya, `/api/attempts/${exam.id}/ping`)).body.violations, 0);
    assert.equal((await warn(riya, exam, 'nonsense')).status, 400);
  });
});

describe('the report', () => {
  test('is refused when the faculty has not allowed it', async () => {
    const quizId = await published();
    const exam = await begin(riya, quizId);
    await submit(riya, exam);
    assert.equal((await riya.get(`/api/attempts/${exam.id}/report`)).status, 403);
  });

  test('waits until the answers cannot help a retake, then lists missed questions first', async () => {
    const quizId = await published({ allowReport: true, maxAttempts: 2 });
    const exam = await begin(riya, quizId);
    const done = (await submit(riya, exam, { answers: answersFor(exam, ['mcq']), rev: 1 })).body.result;
    assert.equal(done.report, 'later');
    const early = await riya.get(`/api/attempts/${exam.id}/report`);
    assert.equal(early.status, 409);
    assert.ok(!early.text.includes(SECRET_TYPED));
    await post(faculty, `/api/quizzes/${quizId}/close`);
    const report = await riya.get(`/api/attempts/${exam.id}/report`);
    assert.equal(report.status, 200, report.text);
    assert.deepEqual(report.body.items.map((item) => item.correct), [false, false, true]);
    assert.equal(report.body.items.at(-1).explanation, EXPLAIN);
    assert.equal(report.body.student.regId, 'STU001');
  });

  test('wording fixed after the exam shows in the report', async () => {
    const quizId = await published({ allowReport: true });
    const exam = await begin(riya, quizId);
    await submit(riya, exam);
    const questionId = exam.questions.find((q) => q.kind === 'tf').id;
    assert.equal((await patch(faculty, `/api/quizzes/${quizId}/questions/${questionId}`, { body: 'A max-heap has its largest key on top' })).status, 200);
    assert.match((await riya.get(`/api/attempts/${exam.id}/report`)).text, /largest key on top/);
  });
});
