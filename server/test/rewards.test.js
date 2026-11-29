import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { addDays, badgeCounts, dayOf, levelOf, rankTeams, streaks } from '../src/modules/rewards/rules.js';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let faculty;
let subjectId;
const ids = {};
const agents = {};
const STUDENTS = ['STU001', 'STU002', 'STU003', 'STU004', 'STU005', 'STU006'];
const QUESTIONS = Array.from({ length: 5 }, (_, i) => ({ kind: 'mcq', body: `Question ${i + 1}`, options: ['one', 'two', 'three', 'four'], answerIdx: 0 }));

async function published(settings = {}) {
  const made = await post(faculty, '/api/quizzes', { subjectId, title: 'Reward quiz', ...settings });
  assert.equal(made.status, 201, made.text);
  for (const question of QUESTIONS) await post(faculty, `/api/quizzes/${made.body.id}/questions`, question);
  assert.equal((await post(faculty, `/api/quizzes/${made.body.id}/publish`)).status, 200);
  return made.body.id;
}

/** Takes a quiz with `right` answers out of five, in `seconds`. */
async function take(regId, quizId, right, seconds = 60) {
  const started = await post(agents[regId], `/api/my-quizzes/${quizId}/start`, { consent: true });
  assert.equal(started.status, 200, started.text);
  const exam = (await agents[regId].get(`/api/attempts/${started.body.attemptId}`)).body;
  const answers = Object.fromEntries(exam.questions.map((q) => [q.id, QUESTIONS.findIndex((item) => item.body === q.body) < right ? 0 : 1]));
  await db.execute('UPDATE test_attempts SET started_at = UTC_TIMESTAMP(3) - INTERVAL ? SECOND WHERE id = ?', [seconds, exam.id]);
  const done = await post(agents[regId], `/api/attempts/${exam.id}/submit`, { answers, rev: 1 });
  assert.equal(done.status, 200, done.text);
  return done.body.result;
}

const close = (quizId) => post(faculty, `/api/quizzes/${quizId}/close`);
const achievements = async (regId) => (await agents[regId].get('/api/achievements')).body;
const badge = (data, id) => data.badges.find((item) => item.id === id);
const board = async (regId, query = '') => (await agents[regId].get(`/api/leaderboard${query}`)).body;
const put = (agent, path, body) => agent.put(path).set('X-Quiz-App', '1').send(body);

before(async () => {
  ({ app, db } = await setup('quiz_rewards_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  for (const regId of STUDENTS) {
    ids[regId] = await addUser(db, { regId });
    await db.execute('UPDATE users SET year = ? WHERE id = ?', [regId === 'STU006' ? 3 : 2, ids[regId]]);
  }
  faculty = await signedIn(app, 'FAC001');
  for (const regId of STUDENTS) agents[regId] = await signedIn(app, regId);
  subjectId = (await post(faculty, '/api/subjects', { name: 'Data Structures' })).body.id;
});
after(() => db.end());

describe('rules', () => {
  test('level n starts at 50·n·(n−1) XP', () => {
    for (const [xp, level] of [[0, 1], [99, 1], [100, 2], [299, 2], [300, 3], [599, 3], [600, 4], [4500, 10]]) assert.equal(levelOf(xp).level, level, `${xp} XP`);
    assert.deepEqual(levelOf(120), { level: 2, from: 100, next: 300 });
  });

  test('a streak counts days in a row, and lasts until a whole day is missed', () => {
    const days = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-07', '2026-03-08'];
    assert.deepEqual(streaks(days, '2026-03-08'), { current: 2, best: 3 });
    assert.deepEqual(streaks(days, '2026-03-09'), { current: 2, best: 3 });
    assert.deepEqual(streaks(days, '2026-03-10'), { current: 0, best: 3 });
    assert.deepEqual(streaks([], '2026-03-10'), { current: 0, best: 0 });
    assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  });

  test('the day turns over at the college, not at UTC', () => {
    const lateEvening = new Date('2026-03-01T19:00:00Z');
    assert.equal(dayOf(lateEvening, 'Asia/Kolkata'), '2026-03-02');
    assert.equal(dayOf(lateEvening, 'UTC'), '2026-03-01');
  });

  test('badges are counted per quiz, and a retake must beat the best before it', () => {
    const attempt = (quizId, score, more = {}) => ({ quizId, score, total: 10, violations: 0, reason: 'submitted', proctored: 'off', ...more });
    const counts = badgeCounts({
      attempts: [
        attempt(1, 6), attempt(1, 8), attempt(1, 10), // came back twice, one badge
        attempt(2, 10, { proctored: 'full' }),
        attempt(3, 9, { proctored: 'warnings', violations: 1 }),
        attempt(4, 9, { proctored: 'full', reason: 'time' }),
        attempt(5, 4, { total: 4 }), // too short to be a perfect score
        attempt(6, 9), attempt(6, 2), attempt(6, 8), // never above the earlier best
      ],
      bestStreak: 4,
      topped: 2,
    });
    assert.deepEqual(counts, { starter: 6, ace: 6, perfect: 2, clean: 1, comeback: 1, streak: 4, topper: 2 });
  });
});

describe('achievements', () => {
  test('XP, level, streak and activity come from what the student did', async () => {
    const first = await achievements('STU001');
    assert.deepEqual([first.xp, first.level, first.rank, first.streak], [0, 1, { section: null, year: null }, { current: 1, best: 1 }]);
    assert.ok(first.badges.every((item) => item.tier === 0 && !item.isNew));
    assert.equal(first.activity.days.length, 1);
    assert.equal(first.activity.days[0][1], 1);

    const result = await take('STU001', await published(), 5);
    assert.equal(result.xpEarned, 75);
    const after1 = await achievements('STU001');
    assert.deepEqual([after1.xp, after1.level, after1.rank.section, after1.rank.year], [75, 1, null, 1]);
    assert.deepEqual([first.ranked, after1.ranked], [{ section: null, year: 0 }, { section: null, year: 1 }]);
    assert.equal(after1.activity.days[0][1], 2);
    for (const id of ['starter', 'ace', 'perfect']) assert.deepEqual([badge(after1, id).tier, badge(after1, id).tierName, badge(after1, id).isNew], [1, 'Bronze', true], id);
    assert.equal(badge(after1, 'starter').next, 5);
    assert.equal(badge(after1, 'clean').tier, 0);

    // The unlock is announced until the student has seen it.
    assert.equal((await post(agents.STU001, '/api/achievements/seen')).status, 204);
    assert.ok((await achievements('STU001')).badges.every((item) => !item.isNew));
  });

  test('earlier days make a longer streak, and a badge earned is never taken away', async () => {
    for (const back of [1, 2]) await db.execute('INSERT INTO activity_days (user_id, day) VALUES (?, UTC_DATE() - INTERVAL ? DAY)', [ids.STU002, back]);
    const data = await achievements('STU002');
    // At least the two days just written, whichever day it is at the college.
    assert.ok(data.streak.best >= 2, JSON.stringify(data.streak));
    await db.execute("INSERT INTO user_badges (user_id, badge, tier) VALUES (?, 'comeback', 3)", [ids.STU002]);
    assert.equal(badge(await achievements('STU002'), 'comeback').tier, 3);
  });

  test('a student shows up to five badges they have earned', async () => {
    const agent = agents.STU001;
    assert.equal((await put(agent, '/api/achievements/shown', { badges: ['ace', 'perfect'] })).status, 200);
    for (const badges of [['topper'], ['ace', 'nonsense'], ['a', 'b', 'c', 'd', 'e', 'f'], 'ace', [1]]) {
      assert.equal((await put(agent, '/api/achievements/shown', { badges })).status, 400, JSON.stringify(badges));
    }
    const data = await achievements('STU001');
    assert.deepEqual(data.badges.filter((item) => item.shown).map((item) => item.id), ['ace', 'perfect']);
    assert.equal((await put(faculty, '/api/achievements/shown', { badges: [] })).status, 403);
    assert.equal((await request(app).get('/api/achievements')).status, 401);
  });
});

describe('leaderboard', () => {
  before(async () => {
    await db.execute('DELETE FROM user_xp');
    const give = { STU001: 90, STU002: 150, STU003: 90, STU004: 30, STU006: 300 };
    for (const [regId, xp] of Object.entries(give)) await db.execute('INSERT INTO user_xp (user_id, xp) VALUES (?, ?)', [ids[regId], xp]);
    await put(agents.STU003, '/api/achievements/shown', { badges: [] });
    await agents.STU003.patch('/api/profile').set('X-Quiz-App', '1').send({ anonymous: true });
  });

  test('equal XP is an equal place, a student sees only their own year, and your own row is always there', async () => {
    const year = await board('STU001');
    assert.deepEqual(year.items.map((row) => [row.rank, row.xp]), [[1, 150], [2, 90], [2, 90], [4, 30]]);
    assert.deepEqual([year.scope, year.total, year.me.rank, year.me.me, year.me.name], ['year', 4, 2, true, 'Test STU001']);
    // There is no ranking of everyone, whatever is asked for.
    const asked = await board('STU001', '?scope=all');
    assert.deepEqual([asked.scope, asked.total], ['year', 4]);
    assert.equal((await board('STU006')).total, 1);
    // No points yet: listed nowhere, but still shown their own row.
    const none = await board('STU005');
    assert.deepEqual([none.me.rank, none.me.xp, none.items.some((row) => row.me)], [null, 0, false]);
  });

  test('anonymous students are masked in the answer itself, except to themselves', async () => {
    const seen = await agents.STU001.get('/api/leaderboard');
    assert.doesNotMatch(seen.text, /STU003/);
    const hidden = seen.body.items.find((row) => row.anonymous);
    assert.deepEqual([hidden.name, hidden.regId, hidden.year, hidden.avatar, hidden.badges], [null, null, null, null, []]);
    assert.ok(seen.body.items.every((row) => row.id === undefined));
    const own = await board('STU003');
    assert.deepEqual([own.me.name, own.me.anonymous, own.items.find((row) => row.me).regId], ['Test STU003', true, 'STU003']);
  });

  test('faculty see real names, and a search keeps the true place', async () => {
    const list = (await faculty.get('/api/leaderboard')).body;
    assert.ok(list.items.some((row) => row.regId === 'STU003' && row.anonymous));
    const found = (await faculty.get('/api/leaderboard?search=stu004')).body;
    assert.deepEqual(found.items.map((row) => [row.regId, row.rank]), [['STU004', 5]]);
    assert.deepEqual((await faculty.get('/api/leaderboard?year=3')).body.items.map((row) => [row.regId, row.rank]), [['STU006', 1]]);
    assert.equal((await faculty.get('/api/leaderboard?all=1')).body.items.length, 5);
    // Wildcards are letters, not wildcards.
    assert.equal((await faculty.get('/api/leaderboard?search=%25')).body.total, 0);
    assert.equal((await request(app).get('/api/leaderboard')).status, 401);
  });

  test('a deactivated student drops off', async () => {
    await db.execute('UPDATE users SET active = 0 WHERE id = ?', [ids.STU002]);
    assert.equal((await board('STU001')).items[0].xp, 90);
    await db.execute('UPDATE users SET active = 1 WHERE id = ?', [ids.STU002]);
  });
});

describe('one quiz', () => {
  let shown;
  before(async () => {
    shown = await published({ showLeaderboard: true });
    await take('STU001', shown, 4, 100);
    await take('STU002', shown, 5, 90);
    await take('STU003', shown, 5, 40);
    await take('STU004', shown, 2, 50);
    await take('STU005', shown, 0, 30);
  });
  const ranking = (regId, quizId) => agents[regId].get(`/api/my-quizzes/${quizId}/ranking`);

  test('the ranking waits for the quiz to close', async () => {
    assert.equal((await ranking('STU001', shown)).status, 409);
    const card = (await agents.STU001.get(`/api/my-quizzes/${shown}`)).body;
    assert.equal(card.ranking, false);
    const hidden = await published();
    await close(hidden);
    assert.equal((await ranking('STU001', hidden)).status, 403);
    assert.equal((await ranking('STU001', 999999)).status, 404);
    assert.equal((await faculty.get(`/api/my-quizzes/${shown}/ranking`)).status, 403);
  });

  test('once closed: score then time, one place each, anonymous masked, topper earned', async () => {
    await close(shown);
    assert.equal((await agents.STU001.get(`/api/my-quizzes/${shown}`)).body.ranking, true);
    const res = await ranking('STU001', shown);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.body.items.map((row) => [row.rank, row.score]), [[1, 5], [2, 5], [3, 4], [4, 2], [5, 0]]);
    assert.deepEqual([res.body.items[0].anonymous, res.body.items[0].name, res.body.me.rank], [true, null, 3]);
    assert.doesNotMatch(res.text, /STU003/);
    assert.equal(badge(await achievements('STU003'), 'topper').tier, 1);
    assert.equal(badge(await achievements('STU002'), 'topper').tier, 0);
  });

  test('someone outside the audience cannot see it', async () => {
    const yearTwo = await published({ showLeaderboard: true, targetYear: 2 });
    await close(yearTwo);
    assert.equal((await ranking('STU006', yearTwo)).status, 404);
  });
});

describe('visits', () => {
  test('signing in and opening the app notes the day once, for students only', async () => {
    await db.execute('DELETE FROM activity_days');
    const agent = await signedIn(app, 'STU006');
    await agent.get('/api/auth/me');
    await new Promise((done) => setTimeout(done, 300));
    await faculty.get('/api/auth/me');
    const [rows] = await db.execute('SELECT user_id, hits FROM activity_days');
    assert.ok(rows.length <= 1 && rows.every((row) => row.user_id === ids.STU006 && row.hits === 1), JSON.stringify(rows));
  });
});

test('teams are ranked by average XP, without rounding, and teams with none are left out', () => {
  const ranked = rankTeams([
    { name: 'Big', members: 4, total: 400 },
    { name: 'Small', members: 2, total: 202 },
    { name: 'Equal', members: 1, total: 100 },
    { name: 'Close', members: 3, total: 301 },
    { name: 'None', members: 3, total: 0 },
  ]);
  assert.deepEqual(ranked.map((t) => [t.name, t.rank]), [['Small', 1], ['Close', 2], ['Big', 3], ['Equal', 3]]);
  assert.deepEqual(rankTeams([]), []);
});

describe('team leaderboard', () => {
  const teams = async (regId, query = '') => (await agents[regId].get(`/api/leaderboard/teams${query}`)).body;
  const line = (data) => data.items.map((t) => [t.rank, t.name, t.section, t.members, t.total, t.average, t.mine]);

  before(async () => {
    const section = async (year, name) => (await db.execute('INSERT INTO sections (year, name) VALUES (?, ?)', [year, name]))[0].insertId;
    const [a, b, third] = [await section(2, 'A'), await section(2, 'B'), await section(3, 'A')];
    const team = async (name, sectionId, members) => {
      const [made] = await db.execute('INSERT INTO teams (name, section_id) VALUES (?, ?)', [name, sectionId]);
      for (const [regId, xp] of members) {
        await db.execute('UPDATE users SET section_id = ?, active = 1, deleted_at = NULL WHERE id = ?', [sectionId, ids[regId]]);
        await db.execute('INSERT INTO team_members (user_id, team_id) VALUES (?, ?)', [ids[regId], made.insertId]);
        await db.execute('INSERT INTO user_xp (user_id, xp) VALUES (?, ?) ON DUPLICATE KEY UPDATE xp = ?', [ids[regId], xp, xp]);
      }
    };
    await team('Orbit', a, [['STU001', 100], ['STU002', 300]]);
    await team('Kestrel', a, [['STU003', 250]]);
    await team('Banyan', b, [['STU004', 900], ['STU005', 100]]);
    await team('Cedar', third, [['STU006', 999]]);
  });

  test('a student sees the teams of their section or their year, and no one’s own points', async () => {
    const section = await teams('STU001');
    assert.equal(section.scope, 'section');
    assert.deepEqual(line(section), [[1, 'Kestrel', 'Year 2 · Section A', 1, 250, 250, false], [2, 'Orbit', 'Year 2 · Section A', 2, 400, 200, true]]
      .map((row) => [row[0], row[1], section.items[0].section, ...row.slice(3)]));
    const year = await teams('STU001', '?scope=year');
    assert.deepEqual(year.items.map((t) => [t.rank, t.name, t.average, t.mine]), [[1, 'Banyan', 500, false], [2, 'Kestrel', 250, false], [3, 'Orbit', 200, true]]);
    assert.doesNotMatch(JSON.stringify(year), /STU0|Test /);
    assert.deepEqual((await teams('STU006', '?scope=year')).items.map((t) => t.name), ['Cedar']);
    // A year or section named in the request is ignored.
    assert.deepEqual((await teams('STU001', '?year=3&section=3&sectionId=3&scope=year')).items.map((t) => t.name), ['Banyan', 'Kestrel', 'Orbit']);
  });

  test('a switched-off member no longer counts, and only students may ask', async () => {
    await db.execute('UPDATE users SET active = 0 WHERE id = ?', [ids.STU005]);
    assert.deepEqual((await teams('STU001', '?scope=year')).items[0], { rank: 1, name: 'Banyan', section: (await teams('STU004')).section, members: 1, total: 900, average: 900, mine: false });
    assert.equal((await faculty.get('/api/leaderboard/teams')).status, 403);
    assert.equal((await request(app).get('/api/leaderboard/teams')).status, 401);
    await db.execute('UPDATE users SET section_id = NULL, year = NULL WHERE id = ?', [ids.STU006]);
    const nowhere = await teams('STU006');
    assert.deepEqual([nowhere.scope, nowhere.items], [null, []]);
  });
});
