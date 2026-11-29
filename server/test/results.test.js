import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let faculty;
let subjectId;
const ids = {};
const agents = {};
const STUDENTS = ['STU001', 'STU002', 'STU003', 'STU004', 'STU005'];

const BANK = [
  { kind: 'mcq', body: 'First in, first out?', options: ['Stack', 'Queue', 'Tree'], answerIdx: 1 },
  { kind: 'tf', body: 'A stack is last in, first out', answerIdx: 0 },
  { kind: 'typed', body: 'Two plus three?', accepted: ['5', 'five'] },
];
const RIGHT = { mcq: 1, tf: 0, typed: '5' };
const WRONG = { mcq: 0, tf: 1, typed: '9' };

async function published(settings = {}) {
  const made = await post(faculty, '/api/quizzes', { subjectId, title: 'Results quiz', questionTypes: ['mcq', 'tf', 'typed'], ...settings });
  assert.equal(made.status, 201, made.text);
  for (const question of BANK) await post(faculty, `/api/quizzes/${made.body.id}/questions`, question);
  assert.equal((await post(faculty, `/api/quizzes/${made.body.id}/publish`)).status, 200);
  return made.body.id;
}

async function begin(regId, quizId) {
  const started = await post(agents[regId], `/api/my-quizzes/${quizId}/start`, { consent: true });
  assert.equal(started.status, 200, started.text);
  return (await agents[regId].get(`/api/attempts/${started.body.attemptId}`)).body;
}

/** `marks` is one of R (right), W (wrong) or - (skipped) per question, in BANK order. */
async function take(regId, quizId, marks, seconds) {
  const exam = await begin(regId, quizId);
  const answers = {};
  for (const question of exam.questions) {
    const mark = marks[BANK.findIndex((item) => item.body === question.body)];
    if (mark !== '-') answers[question.id] = (mark === 'R' ? RIGHT : WRONG)[question.kind];
  }
  await db.execute('UPDATE test_attempts SET started_at = UTC_TIMESTAMP(3) - INTERVAL ? SECOND WHERE id = ?', [seconds, exam.id]);
  const done = await post(agents[regId], `/api/attempts/${exam.id}/submit`, { answers, rev: 1 });
  assert.equal(done.status, 200, done.text);
  return exam.id;
}

const people = async (quizId, group, extra = '') => (await faculty.get(`/api/quizzes/${quizId}/people?group=${group}${extra}`)).body;
const attemptsOf = async (quizId, search = '') => (await faculty.get(`/api/quizzes/${quizId}/attempts?search=${search}`)).body;
const grant = (quizId, userIds, change) => post(faculty, `/api/quizzes/${quizId}/grants`, { userIds, change });

before(async () => {
  ({ app, db } = await setup('quiz_results_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  for (const regId of STUDENTS) {
    ids[regId] = await addUser(db, { regId });
    await db.execute('UPDATE users SET year = ? WHERE id = ?', [regId === 'STU005' ? 3 : 2, ids[regId]]);
  }
  faculty = await signedIn(app, 'FAC001');
  for (const regId of STUDENTS) agents[regId] = await signedIn(app, regId);
  subjectId = (await post(faculty, '/api/subjects', { name: 'Data Structures' })).body.id;
});
after(() => db.end());

describe('only faculty', () => {
  test('students and signed-out callers get none of it', async () => {
    const quizId = await published();
    await take('STU002', quizId, 'RRR', 30);
    const student = agents.STU001;
    const calls = [
      student.get('/api/quizzes/live'), student.get(`/api/quizzes/${quizId}/people`), student.get(`/api/quizzes/${quizId}/attempts`),
      student.get(`/api/quizzes/${quizId}/results`), post(student, `/api/quizzes/${quizId}/grants`, { userIds: [ids.STU001], change: 1 }),
      student.get('/api/reports/quizzes'), student.get(`/api/reports?quizIds=${quizId}`),
    ];
    for (const res of await Promise.all(calls)) {
      assert.equal(res.status, 403, res.text);
      assert.doesNotMatch(res.text, /STU002|Queue/);
    }
    assert.equal((await request(app).get(`/api/quizzes/${quizId}/results`)).status, 401);
    const [[{ n }]] = await db.execute('SELECT COUNT(*) AS n FROM test_attempt_grants');
    assert.equal(n, 0);
  });
});

describe('head counts', () => {
  test('taking now, submitted and not started, with "started, left"', async () => {
    const quizId = await published({ targetYear: 2 });
    await take('STU001', quizId, 'RR-', 100);
    await begin('STU002', quizId);
    const gone = await begin('STU003', quizId);
    await db.execute('UPDATE test_attempts SET last_seen_at = UTC_TIMESTAMP(3) - INTERVAL 3 MINUTE WHERE id = ?', [gone.id]);

    const card = (await faculty.get('/api/quizzes?limit=50')).body.items.find((quiz) => quiz.id === quizId);
    assert.deepEqual(card.counts, { taking: 1, submitted: 1, notStarted: 2, eligible: 4, closed: false });

    const taking = await people(quizId, 'taking');
    assert.deepEqual(taking.items.map((p) => p.regId), ['STU002']);
    assert.deepEqual([taking.items[0].answered, taking.items[0].asked], [0, 3]);
    assert.ok(taking.items[0].remainingMs > 0);
    const waiting = await people(quizId, 'notStarted');
    assert.deepEqual(waiting.items.map((p) => [p.regId, p.left]), [['STU003', true], ['STU004', false]]);
    assert.deepEqual((await people(quizId, 'notStarted', '&search=004')).items.map((p) => p.regId), ['STU004']);

    // The year-3 student does not take this quiz and appears nowhere.
    assert.doesNotMatch(JSON.stringify([taking, waiting]), /STU005/);
    const live = (await faculty.get('/api/quizzes/live')).body;
    const shown = live.live.find((quiz) => quiz.id === quizId);
    assert.equal(shown.counts.submitted, 1);
    // The Dashboard hides Unpublish once a student has started.
    assert.equal(shown.locked, true);
  });

  test('an attempt whose time ran out is closed before it is counted', async () => {
    const quizId = await published({ durationMin: 1 });
    const exam = await begin('STU001', quizId);
    await db.execute('UPDATE test_attempts SET started_at = started_at - INTERVAL 1 HOUR, last_seen_at = last_seen_at - INTERVAL 1 HOUR WHERE id = ?', [exam.id]);
    const done = await people(quizId, 'submitted');
    assert.deepEqual(done.items.map((p) => [p.regId, p.reason, p.timeSec]), [['STU001', 'time', 60]]);
    assert.equal(done.counts.taking, 0);
  });
});

describe('ranking', () => {
  test('higher score, then less time, then earlier; search keeps the true place', async () => {
    const quizId = await published();
    await take('STU001', quizId, 'RR-', 50);
    await take('STU002', quizId, 'RRR', 200);
    await take('STU003', quizId, 'RRR', 90);
    await take('STU004', quizId, 'RR-', 40);
    const ranked = await people(quizId, 'submitted');
    assert.deepEqual(ranked.items.map((p) => [p.rank, p.regId]), [[1, 'STU003'], [2, 'STU002'], [3, 'STU004'], [4, 'STU001']]);
    assert.deepEqual([ranked.items[0].score, ranked.items[0].total, ranked.items[0].percent], [3, 3, 100]);
    assert.deepEqual((await people(quizId, 'submitted', '&search=stu001')).items.map((p) => p.rank), [4]);
  });

  test('the best attempt is the one ranked', async () => {
    const quizId = await published({ maxAttempts: 2 });
    await take('STU001', quizId, 'RRR', 100);
    await take('STU001', quizId, '---', 10);
    const ranked = await people(quizId, 'submitted');
    assert.deepEqual(ranked.items.map((p) => [p.score, p.used]), [[3, 2]]);
  });

  test('20 to a page', async () => {
    const quizId = await published();
    const [[{ hash }]] = await db.query("SELECT password_hash AS hash FROM users WHERE reg_id = 'FAC001'");
    for (let i = 1; i <= 25; i += 1) {
      await db.execute("INSERT INTO users (reg_id, role, name, year, password_hash) VALUES (?, 'student', ?, 4, ?)", [`PAGE${100 + i}`, `Page ${i}`, hash]);
    }
    const first = await people(quizId, 'notStarted');
    const second = await people(quizId, 'notStarted', '&page=2');
    assert.deepEqual([first.items.length, first.total, second.items.length, second.page], [20, 30, 10, 2]);
    await db.execute("DELETE FROM users WHERE reg_id LIKE 'PAGE%'");
  });
});

describe('attempts', () => {
  test('give and remove extra attempts, never below what was used', async () => {
    const quizId = await published();
    await take('STU001', quizId, 'R--', 20);
    assert.equal((await post(agents.STU001, `/api/my-quizzes/${quizId}/start`, { consent: true })).body.error, 'no_attempts');

    assert.deepEqual((await grant(quizId, [ids.STU001, ids.STU002], 1)).body, { changed: 2, unchanged: 0 });
    let list = await attemptsOf(quizId);
    assert.deepEqual(list.items.slice(0, 2).map((p) => [p.regId, p.used, p.allowed]), [['STU001', 1, 2], ['STU002', 0, 2]]);
    assert.equal(list.ids.length, 5);

    // The second one is used, so it cannot be taken back.
    await take('STU001', quizId, 'RR-', 20);
    assert.deepEqual((await grant(quizId, [ids.STU001, ids.STU002, ids.STU003], -1)).body, { changed: 1, unchanged: 2 });
    list = await attemptsOf(quizId);
    assert.deepEqual(list.items.slice(0, 3).map((p) => p.allowed), [2, 1, 1]);
    assert.deepEqual((await attemptsOf(quizId, 'STU002')).items.map((p) => p.regId), ['STU002']);
  });

  test('bad grants are refused', async () => {
    const quizId = await published({ targetYear: 2 });
    for (const body of [{ userIds: [ids.STU001], change: 2 }, { userIds: [], change: 1 }, { userIds: [ids.STU005], change: 1 }, { userIds: ['x'], change: 1 }, { change: 1 }]) {
      assert.equal((await post(faculty, `/api/quizzes/${quizId}/grants`, body)).status, 400, JSON.stringify(body));
    }
    const draft = (await post(faculty, '/api/quizzes', { subjectId, title: 'Not yet' })).body.id;
    assert.equal((await grant(draft, [ids.STU001], 1)).status, 409);
    assert.equal((await grant(999999, [ids.STU001], 1)).status, 404);
  });
});

describe('results download data', () => {
  test('answers by question, the key, and who did not attempt', async () => {
    const quizId = await published({ targetYear: 2, shuffleOptions: true });
    await take('STU001', quizId, 'WR-', 30);
    await take('STU002', quizId, 'RRR', 30);
    await begin('STU003', quizId);
    const data = (await faculty.get(`/api/quizzes/${quizId}/results`)).body;
    assert.deepEqual(data.questions.map((q) => q.key), ['B', 'True', '5 / five']);
    assert.deepEqual(data.rows.map((row) => [row.rank, row.regId, row.score, row.attempted, row.skipped]), [[1, 'STU002', 3, 3, 0], [2, 'STU001', 1, 2, 1]]);
    // Letters follow the faculty's own order of options, whatever the student saw.
    assert.deepEqual(data.rows[1].answers, [{ state: 'wrong', text: 'A' }, { state: 'right', text: 'True' }, { state: 'skipped', text: '' }]);
    assert.deepEqual(data.notAttempted.map((p) => [p.regId, p.left, p.used]), [['STU003', true, 1], ['STU004', false, 0]]);
  });

  test('a question a student never got is marked absent, not skipped', async () => {
    const quizId = await published({ questionsPerStudent: 2 });
    await take('STU001', quizId, 'RRR', 30);
    const [row] = (await faculty.get(`/api/quizzes/${quizId}/results`)).body.rows;
    assert.equal(row.answers.filter((answer) => answer.state === 'absent').length, 1);
    assert.deepEqual([row.score, row.total, row.skipped], [2, 2, 0]);
  });

  test('a draft or a deleted quiz has none', async () => {
    const draft = (await post(faculty, '/api/quizzes', { subjectId, title: 'Still a draft' })).body.id;
    assert.equal((await faculty.get(`/api/quizzes/${draft}/results`)).status, 409);
    const gone = await published();
    await faculty.delete(`/api/quizzes/${gone}`).set('X-Quiz-App', '1');
    assert.equal((await faculty.get(`/api/quizzes/${gone}/results`)).status, 404);
  });
});

describe('reports', () => {
  let first;
  let second;
  before(async () => {
    await db.query('UPDATE tests SET deleted_at = UTC_TIMESTAMP() WHERE deleted_at IS NULL');
    first = await published();
    second = await published({ targetYear: 2 });
    await take('STU001', first, 'RRR', 30);
    await take('STU002', first, 'R--', 30);
    await take('STU005', first, '---', 30);
    await take('STU001', second, 'RW-', 30);
  });
  const report = (query) => faculty.get(`/api/reports?${query}`);

  test('per quiz, per student and the hardest questions', async () => {
    assert.deepEqual((await faculty.get('/api/reports/quizzes')).body.items.map((q) => q.id), [second, first]);
    const data = (await report(`quizIds=${first},${second}`)).body;
    assert.equal(data.pass, 40);
    assert.deepEqual(data.quizzes.map((q) => [q.id, q.eligible, q.attempted, q.average, q.highest, q.passPercent]),
      [[first, 5, 3, 44, 100, 33], [second, 4, 1, 33, 33, 0]]);
    const riya = data.students.find((s) => s.regId === 'STU001');
    assert.deepEqual([riya.scores[first], riya.scores[second], riya.attempted, riya.average, riya.passed], [100, 33, 2, 67, 1]);
    const late = data.students.find((s) => s.regId === 'STU005');
    assert.equal(Object.hasOwn(late.scores, second), false);
    assert.equal(data.hardest[0].correctPercent, 0);
    assert.ok(data.hardest.every((q, i) => i === 0 || q.correctPercent >= data.hardest[i - 1].correctPercent));
  });

  test('year, dates and pass mark narrow it', async () => {
    const year = (await report(`quizIds=${first}&year=3`)).body;
    assert.deepEqual([year.quizzes[0].eligible, year.quizzes[0].attempted, year.students.map((s) => s.regId)], [1, 1, ['STU005']]);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    assert.equal((await report(`quizIds=${first}&from=${encodeURIComponent(tomorrow)}`)).body.quizzes[0].attempted, 0);
    assert.equal((await report(`quizIds=${first}&pass=30`)).body.quizzes[0].passPercent, 67);
  });

  test('bad choices are refused', async () => {
    const draft = (await post(faculty, '/api/quizzes', { subjectId, title: 'Draft only' })).body.id;
    for (const query of ['', 'quizIds=abc', `quizIds=${draft}`, 'quizIds=999999', `quizIds=${first}&pass=0`, `quizIds=${first}&year=9`, `quizIds=${first}&from=yesterday`]) {
      assert.equal((await report(query)).status, 400, query);
    }
  });
});
