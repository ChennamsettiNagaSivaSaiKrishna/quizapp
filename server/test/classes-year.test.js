// Section leaderboards, limiting quizzes and coding to sections, and moving a year up.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let faculty;
let subjectId;
const ids = {};
const sections = {};
const agents = {};
const patch = (agent, path, body) => agent.patch(path).set('X-Quiz-App', '1').send(body);
const put = (agent, path, body) => agent.put(path).set('X-Quiz-App', '1').send(body);

// name: [year, section, XP]
const STUDENTS = {
  TWO001: [2, 'A', 300], TWO002: [2, 'A', 100], TWO003: [2, 'B', 200], TWO004: [2, null, 50],
  THR001: [3, 'A', 400], FOU001: [4, 'A', 500], FOU002: [4, null, 10],
};

const user = async (regId) => (await db.execute('SELECT year, section_id AS sectionId, active FROM users WHERE reg_id = ?', [regId]))[0][0];
const sectionYear = async (id) => (await db.execute('SELECT year FROM sections WHERE id = ?', [id]))[0][0]?.year ?? null;
const regIds = (items) => items.map((item) => item.regId);
const move = (year, body) => post(faculty, `/api/classes/years/${year}/move-up`, body);

async function quiz(settings, publish = true) {
  const made = await post(faculty, '/api/quizzes', { subjectId, title: 'Section quiz', questionTypes: ['mcq'], ...settings });
  if (made.status !== 201) return made;
  await post(faculty, `/api/quizzes/${made.body.id}/questions`, { kind: 'mcq', body: 'One?', options: ['One', 'Two'], answerIdx: 0 });
  if (publish) assert.equal((await post(faculty, `/api/quizzes/${made.body.id}/publish`)).status, 200);
  return (await faculty.get(`/api/quizzes/${made.body.id}`)).body;
}
const sees = async (regId, quizId) => {
  const res = await agents[regId].get('/api/my-quizzes');
  assert.equal(res.status, 200, res.text);
  return JSON.stringify(res.body).includes(`"id":${quizId},`);
};

before(async () => {
  ({ app, db } = await setup('quiz_year_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  faculty = await signedIn(app, 'FAC001');
  for (const [year, name] of [[2, 'A'], [2, 'B'], [3, 'A'], [4, 'A'], [4, 'Empty']]) {
    sections[`${year}${name}`] = (await post(faculty, '/api/classes/sections', { year, name })).body.id;
  }
  for (const [regId, [year, section, xp]] of Object.entries(STUDENTS)) {
    ids[regId] = await addUser(db, { regId });
    await db.execute('UPDATE users SET year = ?, section_id = ? WHERE id = ?', [year, section ? sections[`${year}${section}`] : null, ids[regId]]);
    await db.execute('INSERT INTO user_xp (user_id, xp) VALUES (?, ?)', [ids[regId], xp]);
    agents[regId] = await signedIn(app, regId);
  }
  subjectId = (await post(faculty, '/api/subjects', { name: 'Maths' })).body.id;
});
after(() => db.end());

describe('leaderboards', () => {
  test('a student sees their own section, with their place in it', async () => {
    const board = (await agents.TWO002.get('/api/leaderboard?scope=section')).body;
    assert.equal(board.scope, 'section');
    assert.equal(board.section, 'Year 2 · Section A');
    assert.deepEqual(regIds(board.items), ['TWO001', 'TWO002']);
    assert.equal(board.me.rank, 2);
    assert.equal((await agents.TWO002.get('/api/leaderboard?scope=year')).body.total, 4);
  });

  test('the request cannot name another section, and without one the year is shown', async () => {
    const other = (await agents.TWO002.get(`/api/leaderboard?scope=section&section=${sections['2B']}`)).body;
    assert.deepEqual(regIds(other.items), ['TWO001', 'TWO002']);
    const none = (await agents.TWO004.get('/api/leaderboard?scope=section')).body;
    assert.deepEqual([none.scope, none.section, none.total], ['year', null, 4]);
  });

  test('there is no ranking of everyone, and a student in no year has none', async () => {
    const asked = (await agents.TWO002.get('/api/leaderboard?scope=all')).body;
    assert.deepEqual([asked.scope, asked.total], ['section', 2]);
    const mine = (await agents.TWO002.get('/api/achievements')).body;
    assert.deepEqual([mine.rank, mine.ranked], [{ section: 2, year: 3 }, { section: 2, year: 4 }]);
    await db.execute('UPDATE users SET year = NULL WHERE id = ?', [ids.TWO004]);
    const none = (await agents.TWO004.get('/api/leaderboard')).body;
    assert.deepEqual([none.scope, none.total, none.items, none.me.rank], [null, 0, [], null]);
    await db.execute('UPDATE users SET year = 2 WHERE id = ?', [ids.TWO004]);
  });

  test('faculty filter by section and each row names it', async () => {
    const board = (await faculty.get(`/api/leaderboard?section=${sections['2A']}&all=1`)).body;
    assert.deepEqual(board.items.map((r) => [r.regId, r.rank, r.section]), [['TWO001', 1, 'A'], ['TWO002', 2, 'A']]);
    assert.equal((await faculty.get('/api/leaderboard?section=abc')).status, 400);
  });
});

describe('quizzes limited to sections', () => {
  let limited;

  test('only those sections get it', async () => {
    limited = await quiz({ targetYear: 2, sectionIds: [sections['2A']] });
    assert.deepEqual([limited.sectionIds, limited.sectionNames, limited.audienceCount], [[sections['2A']], 'A', 2]);
    assert.equal(await sees('TWO001', limited.id), true);
    assert.equal(await sees('TWO003', limited.id), false);
    assert.equal(await sees('TWO004', limited.id), false);
    assert.equal((await post(agents.TWO003, `/api/my-quizzes/${limited.id}/start`, { consent: true })).status, 404);
  });

  test('head counts, the side panel and reports follow it', async () => {
    const panel = (await faculty.get(`/api/quizzes/${limited.id}/people?group=notStarted`)).body;
    assert.deepEqual(regIds(panel.items), ['TWO001', 'TWO002']);
    const open = await quiz({ targetYear: 2 });
    const inB = (await faculty.get(`/api/quizzes/${open.id}/people?group=notStarted&section=${sections['2B']}`)).body;
    assert.deepEqual([regIds(inB.items), inB.counts.eligible], [['TWO003'], 1]);
    const report = (await faculty.get(`/api/reports?quizIds=${open.id}&section=${sections['2B']}`)).body;
    assert.deepEqual([report.quizzes[0].eligible, report.students.map((s) => [s.regId, s.section])], [1, [['TWO003', 'B']]]);
  });

  test('a section of another year is refused', async () => {
    assert.equal((await quiz({ targetYear: 2, sectionIds: [sections['3A']] })).status, 400);
    assert.equal((await quiz({ targetYear: 2, sectionIds: [9999] })).status, 400);
  });

  test('an edit that does not mention sections keeps them; changing the year drops them', async () => {
    const draft = await quiz({ targetYear: 2, sectionIds: [sections['2B']] }, false);
    const renamed = (await patch(faculty, `/api/quizzes/${draft.id}`, { title: 'Renamed' })).body;
    assert.deepEqual(renamed.sectionIds, [sections['2B']]);
    const moved = (await patch(faculty, `/api/quizzes/${draft.id}`, { targetYear: 3 })).body;
    assert.deepEqual([moved.bySection, moved.sectionIds, moved.audienceCount], [false, [], 1]);
  });
});

describe('coding problems for a section', () => {
  test('go to the students of that section', async () => {
    const made = await post(faculty, '/api/coding/problems', { platform: 'own', title: 'Add two', description: 'Add two numbers.' });
    assert.equal(made.status, 201, made.text);
    const problemId = made.body.id ?? made.body.problem.id;
    const res = await post(faculty, `/api/coding/problems/${problemId}/assign`, { to: 'section', sectionId: sections['2A'] });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.body, { added: 2, total: 2 });
    assert.equal((await post(faculty, `/api/coding/problems/${problemId}/assign`, { to: 'section', sectionId: 9999 })).status, 404);
    assert.match(JSON.stringify((await faculty.get('/api/coding')).body), /Year 2 · Section A/);
  });
});

describe('moving up', () => {
  test('a year cannot move into one that still has students', async () => {
    const seen = (await move(2, { dryRun: true })).body;
    assert.deepEqual([seen.to, seen.students], [3, 4]);
    assert.match(seen.blocked, /Move year 3 up first/);
    assert.equal((await move(2, { expect: 4 })).status, 409);
    assert.equal((await user('TWO001')).year, 2);
  });

  test('the last year is switched off, not erased, and signed out', async () => {
    const seen = (await move(4, { dryRun: true })).body;
    assert.deepEqual([seen.to, seen.students, seen.unplaced, seen.blocked], [null, 2, 1, null]);
    assert.equal((await user('FOU001')).active, 1);
    assert.equal((await move(4, { expect: 1 })).status, 409);
    assert.equal((await move(4, { expect: 2 })).status, 200);
    for (const regId of ['FOU001', 'FOU002']) assert.deepEqual(await user(regId), { year: 4, sectionId: null, active: 0 });
    assert.equal((await agents.FOU001.get('/api/profile')).status, 401);
    const [[xp]] = await db.execute('SELECT xp FROM user_xp WHERE user_id = ?', [ids.FOU001]);
    assert.equal(xp.xp, 500);
    assert.equal((await move(4, { expect: 0 })).status, 409);
  });

  test('a switched-off student still in a section is counted, since they move too', async () => {
    await db.execute('UPDATE users SET active = 0 WHERE id = ?', [ids.TWO002]);
    assert.equal((await faculty.get('/api/classes')).body.years[1].students, 4);
    assert.equal((await move(2, { dryRun: true })).body.students, 4);
    await db.execute('UPDATE users SET active = 1 WHERE id = ?', [ids.TWO002]);
  });

  test('sections move with their students and teams', async () => {
    const made = await post(faculty, '/api/teams', { name: 'Movers', memberIds: [ids.THR001], leadId: ids.THR001, sectionId: sections['3A'] });
    assert.equal(made.status, 201, made.text);
    await put(faculty, '/api/classes/years/3', { term: 2 });
    // Year 4 has an empty section A of the same name left over from before.
    await post(faculty, '/api/classes/sections', { year: 4, name: 'A' });
    const seen = (await move(3, { dryRun: true })).body;
    assert.deepEqual([seen.to, seen.students, seen.teams, seen.sections], [4, 1, 1, [{ name: 'A', students: 1, teams: 1 }]]);
    assert.equal((await move(3, { expect: 1 })).status, 200);
    assert.deepEqual(await user('THR001'), { year: 4, sectionId: sections['3A'], active: 1 });
    assert.equal(await sectionYear(sections['3A']), 4);
    // The graduates stay where they were, and the year starts at its first semester again.
    assert.equal((await user('FOU001')).year, 4);
    assert.equal((await faculty.get('/api/classes')).body.years[2].term, 1);
    assert.equal((await (await signedIn(app, 'THR001')).get('/api/profile')).body.year, 4);
  });

  test('then the year below can follow, unplaced students too', async () => {
    const limitedBefore = (await faculty.get('/api/quizzes?status=live')).body.items.find((q) => q.bySection);
    assert.equal((await move(2, { expect: 4 })).status, 200);
    for (const regId of ['TWO001', 'TWO003', 'TWO004']) assert.equal((await user(regId)).year, 3, regId);
    assert.deepEqual((await user('TWO001')).sectionId, sections['2A']);
    // A quiz for year 2's section A does not follow them, and does not open to anyone else.
    const after = (await faculty.get(`/api/quizzes/${limitedBefore.id}`)).body;
    assert.deepEqual([after.bySection, after.audienceCount], [true, 0]);
  });

  test('students cannot move anyone', async () => {
    assert.equal((await post(agents.TWO001, '/api/classes/years/3/move-up', { dryRun: true })).status, 403);
  });
});
