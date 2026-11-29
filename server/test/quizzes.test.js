import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let faculty;
let student;
let subjectId;
const ids = {};

const patch = (agent, path, body) => agent.patch(path).set('X-Quiz-App', '1').send(body);
const put = (agent, path, body) => agent.put(path).set('X-Quiz-App', '1').send(body);
const del = (agent, path) => agent.delete(path).set('X-Quiz-App', '1');
const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString();

const quiz = async (extra = {}) => {
  const res = await post(faculty, '/api/quizzes', { subjectId, title: 'Unit test one', ...extra });
  assert.equal(res.status, 201, res.text);
  return res.body;
};
const mcq = (extra = {}) => ({ kind: 'mcq', body: 'Which has constant average lookup?', options: ['Array', 'Hash table', 'List'], answerIdx: 1, ...extra });
const addQuestion = (id, body = mcq()) => post(faculty, `/api/quizzes/${id}/questions`, body);
const startAttempt = (testId, userId, submitted = false) =>
  db.execute(
    "INSERT INTO test_attempts (test_id, user_id, attempt_no, paper, started_at, last_seen_at, submitted_at) VALUES (?, ?, 1, '[]', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), ?)",
    [testId, userId, submitted ? new Date() : null],
  );

before(async () => {
  ({ app, db } = await setup('quiz_quizzes_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  ids.s1 = await addUser(db, { regId: 'STU001' });
  ids.s2 = await addUser(db, { regId: 'STU002' });
  await db.execute('UPDATE users SET year = 2 WHERE id = ?', [ids.s1]);
  await db.execute('UPDATE users SET year = 3 WHERE id = ?', [ids.s2]);
  faculty = await signedIn(app, 'FAC001');
  student = await signedIn(app, 'STU001');
  subjectId = (await post(faculty, '/api/subjects', { name: 'Data Structures' })).body.id;
});
after(() => db.end());

describe('access', () => {
  test('students and signed-out callers get nothing, and never see an answer', async () => {
    const made = await quiz();
    await addQuestion(made.id);
    const calls = [
      student.get('/api/quizzes'), student.get(`/api/quizzes/${made.id}`), student.get(`/api/quizzes/${made.id}/questions`),
      post(student, '/api/quizzes', { subjectId, title: 'Mine' }), post(student, `/api/quizzes/${made.id}/publish`),
      addQuestionAs(student, made.id), del(student, `/api/quizzes/${made.id}`),
    ];
    for (const res of await Promise.all(calls)) {
      assert.equal(res.status, 403);
      assert.doesNotMatch(res.text, /Hash table|answerIdx/);
    }
    assert.equal((await request(app).get(`/api/quizzes/${made.id}/questions`)).status, 401);
  });
});
function addQuestionAs(agent, id) {
  return post(agent, `/api/quizzes/${id}/questions`, mcq());
}

describe('settings', () => {
  test('defaults follow the spec', async () => {
    const made = await quiz({ title: '  Linked   lists  ' });
    assert.deepEqual(
      [made.title, made.status, made.durationMin, made.maxAttempts, made.shuffleQuestions, made.shuffleOptions, made.allowReport, made.showLeaderboard, made.proctored, made.questionTypes],
      ['Linked lists', 'draft', 30, 1, true, false, false, false, 'off', ['mcq']],
    );
  });

  test('bad settings are refused', async () => {
    const wrong = [
      { title: 'ab' }, { title: 'x'.repeat(201) }, { subjectId: 999 }, { subjectId: null }, { durationMin: 0 }, { durationMin: 241 },
      { durationMin: 10, minSubmitMin: 10 }, { maxAttempts: 11 }, { maxAttempts: 0 }, { visibility: 'everyone' }, { targetYear: 9 },
      { closesAt: 'tomorrow' }, { closesAt: '2030-01-01 10:00' }, { opensAt: inDays(3), closesAt: inDays(2) },
      { proctored: 'maximum' }, { questionTypes: [] }, { questionTypes: ['code'] }, { shuffleOptions: 'yes' }, { questionsPerStudent: 0 },
    ];
    for (const extra of wrong) {
      const res = await post(faculty, '/api/quizzes', { subjectId, title: 'Valid title', ...extra });
      assert.equal(res.status, 400, JSON.stringify(extra));
    }
  });

  test('extra fields cannot set the status, owner or deletion', async () => {
    const made = await quiz({ status: 'live', createdBy: ids.s1, deletedAt: inDays(1) });
    assert.equal(made.status, 'draft');
    assert.notEqual(made.createdBy, ids.s1);
    assert.equal(made.deletedAt, null);
  });

  test('audience: everyone, one year, or chosen students only', async () => {
    assert.equal((await quiz()).audienceCount, 2);
    assert.equal((await quiz({ targetYear: 3 })).audienceCount, 1);
    const chosen = await quiz({ visibility: 'selected', studentIds: [ids.s2], targetYear: 3 });
    assert.deepEqual([chosen.audienceCount, chosen.targetYear, chosen.students.map((s) => s.regId)], [1, null, ['STU002']]);
    const [[{ facultyId }]] = await db.query("SELECT id AS facultyId FROM users WHERE reg_id = 'FAC001'");
    assert.equal((await patch(faculty, `/api/quizzes/${chosen.id}`, { studentIds: [facultyId] })).status, 400);
    const back = await patch(faculty, `/api/quizzes/${chosen.id}`, { visibility: 'all' });
    assert.deepEqual([back.body.audienceCount, back.body.students], [2, []]);

    const resolved = await post(faculty, '/api/quizzes/resolve-students', { regIds: ['stu001', 'STU001', 'FAC001', 'NOBODY9', "' OR 1=1"] });
    assert.deepEqual(resolved.body.students.map((s) => s.regId), ['STU001']);
    assert.equal(resolved.body.unknown.length, 3);
  });
});

describe('questions', () => {
  test('each type is checked, and only chosen types are accepted', async () => {
    const made = await quiz({ questionTypes: ['typed', 'mcq', 'tf'] });
    assert.deepEqual(made.questionTypes, ['mcq', 'tf', 'typed']);
    const good = [
      mcq(), { kind: 'tf', body: 'A queue is FIFO', answerIdx: 0 },
      { kind: 'typed', body: 'Height of a root-only tree?', accepted: ['0', ' zero ', 'Zero', ''] },
    ];
    for (const body of good) assert.equal((await addQuestion(made.id, body)).status, 201, body.kind);
    const wrong = [
      mcq({ options: ['only'] }), mcq({ options: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), mcq({ options: ['a', '', 'c'] }), mcq({ options: ['a', 'A'] }),
      mcq({ answerIdx: 3 }), mcq({ answerIdx: null }), mcq({ body: '  ' }), { kind: 'tf', body: 'x', answerIdx: 2 },
      { kind: 'typed', body: 'x', accepted: [] }, { kind: 'typed', body: 'x', accepted: Array.from({ length: 21 }, (_, i) => `a${i}`) },
      { kind: 'typed', body: 'x', accepted: ['y'.repeat(301)] }, { kind: 'code', body: 'x' },
    ];
    for (const body of wrong) assert.equal((await addQuestion(made.id, body)).status, 400, JSON.stringify(body).slice(0, 80));
    const { items } = (await faculty.get(`/api/quizzes/${made.id}/questions`)).body;
    assert.deepEqual(items.map((q) => [q.position, q.kind]), [[1, 'mcq'], [2, 'tf'], [3, 'typed']]);
    assert.deepEqual(items[2].accepted, ['0', 'zero']);
    // A type in use cannot be switched off.
    assert.equal((await patch(faculty, `/api/quizzes/${made.id}`, { questionTypes: ['mcq'] })).status, 409);
    const only = await quiz();
    assert.equal((await addQuestion(only.id, { kind: 'tf', body: 'x', answerIdx: 0 })).status, 400);
  });

  test('reorder and delete keep positions in step', async () => {
    const made = await quiz();
    const added = [];
    for (const body of ['one', 'two', 'three']) added.push((await addQuestion(made.id, mcq({ body }))).body.id);
    assert.equal((await put(faculty, `/api/quizzes/${made.id}/questions/order`, { ids: [added[0], added[1]] })).status, 400);
    assert.equal((await put(faculty, `/api/quizzes/${made.id}/questions/order`, { ids: [added[2], added[0], added[1]] })).status, 204);
    assert.equal((await del(faculty, `/api/quizzes/${made.id}/questions/${added[0]}`)).status, 204);
    const { items } = (await faculty.get(`/api/quizzes/${made.id}/questions`)).body;
    assert.deepEqual(items.map((q) => [q.position, q.body]), [[1, 'three'], [2, 'two']]);
    // A question of another quiz cannot be reached through this one.
    const other = await quiz();
    assert.equal((await patch(faculty, `/api/quizzes/${other.id}/questions/${added[1]}`, { body: 'x' })).status, 404);
    assert.equal((await del(faculty, `/api/quizzes/${other.id}/questions/${added[1]}`)).status, 404);
  });

  test('upload: letters, True/False and | answers; bad rows get reasons', async () => {
    const made = await quiz({ questionTypes: ['mcq', 'tf', 'typed'] });
    const rows = [
      { type: 'Multiple choice', question: 'Pick B', options: ['x', 'y'], answer: 'b', explanation: 'because' },
      { type: 'True/False', question: 'Sky is up', answer: 'TRUE' },
      { type: 'typed', question: 'Two?', answer: '2 | two' },
      { type: 'essay', question: 'Write', answer: 'x' },
      { type: 'mcq', question: 'No answer', options: ['x', 'y'], answer: 'C' },
      { type: 'mcq', question: '', options: ['x', 'y'], answer: 'A' },
      { type: 'tf', question: 'Maybe', answer: 'yes' },
      { question: 'No type', answer: 'A' },
    ];
    const dry = await post(faculty, `/api/quizzes/${made.id}/questions/upload`, { rows, dryRun: true });
    assert.deepEqual([dry.body.ready, dry.body.created, dry.body.skipped.length], [3, 0, 5]);
    const res = await post(faculty, `/api/quizzes/${made.id}/questions/upload`, { rows });
    assert.equal(res.body.created, 3);
    assert.deepEqual(res.body.skipped.map((s) => s.row), [5, 6, 7, 8, 9]);
    const { items } = (await faculty.get(`/api/quizzes/${made.id}/questions`)).body;
    assert.deepEqual([items[0].answerIdx, items[1].answerIdx, items[2].accepted], [1, 0, ['2', 'two']]);

    // One type only: no Type column needed.
    const single = await quiz();
    const one = await post(faculty, `/api/quizzes/${single.id}/questions/upload`, { rows: [{ question: 'Q', options: ['a', 'b'], answer: 'A' }] });
    assert.equal(one.body.created, 1);
  });

  test('a large question bank is accepted on the upload route only', async () => {
    const made = await quiz();
    const rows = Array.from({ length: 500 }, (_, i) => ({ question: `Q${i} ${'x'.repeat(400)}`, options: ['a', 'b'], answer: 'A' }));
    const res = await post(faculty, `/api/quizzes/${made.id}/questions/upload`, { rows });
    assert.equal(res.body.created, 500);
    assert.equal((await addQuestion(made.id)).status, 400);
    assert.equal((await post(faculty, '/api/quizzes', { subjectId, title: 'x'.repeat(200_000) })).status, 413);
  });
});

describe('publish, close and lock', () => {
  test('publishing needs questions, enough of them, students and a future date', async () => {
    const made = await quiz();
    const publish = () => post(faculty, `/api/quizzes/${made.id}/publish`);
    assert.match((await publish()).body.message, /at least one question/);
    await addQuestion(made.id);
    await patch(faculty, `/api/quizzes/${made.id}`, { questionsPerStudent: 5 });
    assert.match((await publish()).body.message, /only 1/);
    await patch(faculty, `/api/quizzes/${made.id}`, { questionsPerStudent: null, visibility: 'selected' });
    assert.match((await publish()).body.message, /student/);
    await patch(faculty, `/api/quizzes/${made.id}`, { visibility: 'all', closesAt: inDays(-1) });
    assert.match((await publish()).body.message, /passed/);
    await patch(faculty, `/api/quizzes/${made.id}`, { closesAt: inDays(2) });
    assert.equal((await publish()).body.status, 'live');
    assert.equal((await publish()).status, 409);
    // A published quiz cannot be edited into an unpublishable one.
    assert.equal((await patch(faculty, `/api/quizzes/${made.id}`, { closesAt: inDays(-1) })).status, 409);
    const [{ id: only }] = (await faculty.get(`/api/quizzes/${made.id}/questions`)).body.items;
    assert.equal((await del(faculty, `/api/quizzes/${made.id}/questions/${only}`)).status, 409);
  });

  test('upcoming, close and reopen', async () => {
    const made = await quiz({ opensAt: inDays(1), closesAt: inDays(2) });
    await addQuestion(made.id);
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/publish`)).body.status, 'upcoming');
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/close`)).body.status, 'closed');
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/close`)).status, 409);
    assert.equal((await patch(faculty, `/api/quizzes/${made.id}`, { closesAt: inDays(5) })).status, 409);
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/reopen`, { closesAt: inDays(-1) })).status, 400);
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/reopen`, { closesAt: inDays(3) })).body.status, 'live');
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/unpublish`)).body.status, 'draft');
  });

  test('once a student starts, only wording can change', async () => {
    const made = await quiz({ questionTypes: ['mcq', 'typed'] });
    const first = (await addQuestion(made.id)).body.id;
    const typed = (await addQuestion(made.id, { kind: 'typed', body: 'Two?', accepted: ['2'] })).body.id;
    await post(faculty, `/api/quizzes/${made.id}/publish`);
    await startAttempt(made.id, ids.s1, true);

    const q = `/api/quizzes/${made.id}/questions`;
    assert.equal((await patch(faculty, `${q}/${first}`, { body: 'Fixed wording', options: ['Arrays', 'Hash tables', 'Lists'], explanation: 'why' })).status, 200);
    for (const change of [{ answerIdx: 0 }, { options: ['a', 'b'], answerIdx: 1 }, { options: ['a', 'b', 'c', 'd'] }, { kind: 'typed', accepted: ['x'] }]) {
      assert.equal((await patch(faculty, `${q}/${first}`, change)).status, 409, JSON.stringify(change));
    }
    assert.equal((await patch(faculty, `${q}/${typed}`, { accepted: ['2', 'two'] })).status, 409);
    assert.equal((await addQuestion(made.id)).status, 409);
    assert.equal((await del(faculty, `${q}/${first}`)).status, 409);
    assert.equal((await put(faculty, `${q}/order`, { ids: [typed, first] })).status, 409);
    assert.equal((await post(faculty, `${q}/upload`, { rows: [{ question: 'x', options: ['a', 'b'], answer: 'A' }] })).status, 409);
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/unpublish`)).status, 409);
    assert.equal((await patch(faculty, `/api/quizzes/${made.id}`, { questionsPerStudent: 1 })).status, 409);
    assert.equal((await patch(faculty, `/api/quizzes/${made.id}`, { title: 'A better title' })).status, 200);
    const listed = (await faculty.get(`/api/quizzes/${made.id}`)).body;
    assert.deepEqual([listed.locked, listed.submitted], [true, 1]);
  });
});

describe('delete and the list', () => {
  test('delete, restore as draft, and erase only with the typed word', async () => {
    const made = await quiz({ title: 'To be removed' });
    await addQuestion(made.id);
    await post(faculty, `/api/quizzes/${made.id}/publish`);
    await startAttempt(made.id, ids.s2);

    assert.equal((await post(faculty, `/api/quizzes/${made.id}/purge`, { confirm: 'DELETE' })).status, 404);
    assert.equal((await del(faculty, `/api/quizzes/${made.id}`)).status, 204);
    assert.equal((await faculty.get(`/api/quizzes/${made.id}`)).status, 404);
    assert.equal((await addQuestion(made.id)).status, 404);
    assert.equal((await faculty.get('/api/quizzes?search=To be removed')).body.total, 0);
    assert.equal((await faculty.get('/api/quizzes?tab=deleted&search=To be removed')).body.total, 1);
    // The attempt is still there, so a student who was in the middle of it can finish.
    const [[{ n }]] = await db.execute('SELECT COUNT(*) AS n FROM test_attempts WHERE test_id = ?', [made.id]);
    assert.equal(n, 1);

    assert.equal((await post(faculty, `/api/quizzes/${made.id}/restore`)).body.status, 'draft');
    await del(faculty, `/api/quizzes/${made.id}`);
    const preview = (await faculty.get(`/api/quizzes/${made.id}/purge`)).body;
    assert.deepEqual([preview.questions, preview.attempts, preview.photos], [1, 1, 0]);
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/purge`, { confirm: 'delete' })).status, 400);
    assert.equal((await post(faculty, `/api/quizzes/${made.id}/purge`, { confirm: 'DELETE' })).status, 204);
    assert.equal((await faculty.get(`/api/quizzes/${made.id}/purge`)).status, 404);
  });

  test('status counts, filters, search, mine and every sort', async () => {
    const all = (await faculty.get('/api/quizzes?limit=50')).body;
    assert.equal(all.counts.all, all.counts.live + all.counts.draft + all.counts.upcoming + all.counts.closed);
    const liveOnly = (await faculty.get('/api/quizzes?status=live&limit=50')).body;
    assert.ok(liveOnly.items.length && liveOnly.items.every((item) => item.status === 'live'));
    assert.equal(liveOnly.total, all.counts.live);
    assert.equal((await faculty.get('/api/quizzes?search=%25')).body.total, 0);
    assert.equal((await faculty.get(`/api/quizzes?subjectId=${subjectId}`)).body.total, all.counts.all);
    assert.equal((await faculty.get('/api/quizzes?mine=1')).body.total, all.counts.all);
    for (const sort of ['recent', 'oldest', 'closing', 'closed', 'az', 'za', 'most', 'fewest', 'taking', 'nonsense;DROP TABLE']) {
      assert.equal((await faculty.get(`/api/quizzes?sort=${encodeURIComponent(sort)}`)).status, 200, sort);
    }
    const az = (await faculty.get('/api/quizzes?sort=az&limit=50')).body.items.map((i) => i.title.toLowerCase());
    assert.deepEqual(az, [...az].sort((a, b) => a.localeCompare(b)));
    assert.equal((await faculty.get('/api/quizzes?sort=taking')).body.items[0].takingNow >= 0, true);
    assert.equal((await del(faculty, `/api/subjects/${subjectId}`)).status, 409);
  });
});
