import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let faculty;
let student;
const ids = {};
const patch = (agent, path, body) => agent.patch(path).set('X-Quiz-App', '1').send(body);
const put = (agent, path, body) => agent.put(path).set('X-Quiz-App', '1').send(body);
const remove = (agent, path) => agent.delete(path).set('X-Quiz-App', '1');

// STU001-004 are in year 2, STU005 in year 3, STU006 has no year. A, B are year 2 sections.
const STUDENTS = ['STU001', 'STU002', 'STU003', 'STU004', 'STU005', 'STU006'];
let A;
let B;

const userRow = async (regId) => (await db.execute('SELECT year, section_id AS sectionId FROM users WHERE reg_id = ?', [regId]))[0][0];
const teamRow = async (name) => (await db.execute('SELECT id, section_id AS sectionId, lead_id AS leadId FROM teams WHERE name = ?', [name]))[0][0];
const memberIds = async (teamId) => (await db.execute('SELECT user_id AS id FROM team_members WHERE team_id = ? ORDER BY user_id', [teamId]))[0].map((row) => row.id);
const team = (name, regIds, extra = {}) => post(faculty, '/api/teams', { name, memberIds: regIds.map((r) => ids[r]), leadId: ids[regIds[0]], ...extra });
const detail = async (sectionId) => (await faculty.get(`/api/classes/sections/${sectionId}`)).body;
const into = (sectionId, regIds) => post(faculty, `/api/classes/sections/${sectionId}/students`, { studentIds: regIds.map((r) => ids[r]) });

before(async () => {
  ({ app, db } = await setup('quiz_classes_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  for (const regId of STUDENTS) ids[regId] = await addUser(db, { regId });
  await db.query("UPDATE users SET year = 2 WHERE reg_id IN ('STU001', 'STU002', 'STU003', 'STU004')");
  await db.query("UPDATE users SET year = 3 WHERE reg_id = 'STU005'");
  faculty = await signedIn(app, 'FAC001');
  student = await signedIn(app, 'STU001');
});
after(() => db.end());

describe('years and sections', () => {
  test('a team made before any section exists has none', async () => {
    const made = await team('Early', ['STU003', 'STU004']);
    assert.equal(made.status, 201, made.text);
    assert.equal(made.body.team.section, null);
  });

  test('faculty add and rename sections; names are unique within a year', async () => {
    const first = await post(faculty, '/api/classes/sections', { year: 2, name: ' A ' });
    assert.equal(first.status, 201, first.text);
    assert.equal(first.body.name, 'A');
    A = first.body.id;
    B = (await post(faculty, '/api/classes/sections', { year: 2, name: 'Bee' })).body.id;
    assert.equal((await post(faculty, '/api/classes/sections', { year: 2, name: 'a' })).status, 409);
    assert.equal((await post(faculty, '/api/classes/sections', { year: 3, name: 'A' })).status, 201);
    for (const body of [{ year: 9, name: 'X' }, { name: 'X' }, { year: 2, name: '' }, { year: 2, name: 'x'.repeat(21) }]) {
      assert.equal((await post(faculty, '/api/classes/sections', body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await patch(faculty, `/api/classes/sections/${B}`, { name: 'A' })).status, 409);
    assert.equal((await patch(faculty, `/api/classes/sections/${B}`, { name: 'B' })).status, 200);
  });

  test('a year is annual or runs in semesters', async () => {
    assert.deepEqual((await put(faculty, '/api/classes/years/2', { term: 1 })).body, { year: 2, term: 1, semester: 3 });
    assert.equal((await put(faculty, '/api/classes/years/2', { term: 3 })).status, 400);
    const { years } = (await faculty.get('/api/classes')).body;
    assert.deepEqual(years.map((y) => [y.year, y.semester, y.students, y.unplaced]), [[1, null, 0, 0], [2, 3, 4, 4], [3, null, 1, 1], [4, null, 0, 0]]);
    assert.deepEqual(years[1].sections.map((s) => s.name), ['A', 'B']);
    await put(faculty, '/api/classes/years/2', { term: null });
    assert.equal((await faculty.get('/api/classes')).body.years[1].semester, null);
  });

  test('students cannot reach any of it', async () => {
    for (const path of ['/api/classes', `/api/classes/sections/${A}`]) assert.equal((await student.get(path)).status, 403, path);
    assert.equal((await post(student, '/api/classes/sections', { year: 2, name: 'Z' })).status, 403);
    assert.equal((await post(student, `/api/classes/sections/${A}/students`, { studentIds: [ids.STU001] })).status, 403);
  });
});

describe('putting students in sections', () => {
  test('chosen students go in; those of another year are refused with a reason', async () => {
    const offered = (await faculty.get(`/api/classes/sections/${A}/candidates`)).body.items.map((p) => p.regId);
    assert.deepEqual(offered, ['STU001', 'STU002', 'STU003', 'STU004', 'STU006']);
    const res = await into(A, ['STU001', 'STU002', 'STU005']);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.body.added, res.body.skipped], [2, [{ regId: 'STU005', reason: 'In year 3, not year 2' }]]);
    assert.deepEqual((await detail(A)).students.map((p) => p.regId), ['STU001', 'STU002']);
  });

  test('a list of roll numbers is checked first, then added; a student with no year takes the section\'s', async () => {
    const regIds = ['stu006', 'STU001', 'NOPE123', '??'];
    const check = await post(faculty, `/api/classes/sections/${A}/students`, { regIds, dryRun: true });
    assert.deepEqual(check.body.ready.map((p) => p.regId), ['STU006']);
    assert.equal(check.body.added, 0);
    assert.deepEqual(check.body.skipped.map((s) => s.regId).sort(), ['??', 'NOPE123', 'STU001']);
    assert.equal((await userRow('STU006')).sectionId, null);
    assert.equal((await post(faculty, `/api/classes/sections/${A}/students`, { regIds })).body.added, 1);
    assert.deepEqual(await userRow('STU006'), { year: 2, sectionId: A });
  });

  test('an older team with no section can still be renamed, but takes no one new', async () => {
    const early = await teamRow('Early');
    const rename = await patch(faculty, `/api/teams/${early.id}`, { name: 'Early birds', memberIds: [ids.STU003, ids.STU004], leadId: ids.STU003 });
    assert.equal(rename.status, 200, rename.text);
    const added = await patch(faculty, `/api/teams/${early.id}`, { name: 'Early birds', memberIds: [ids.STU003, ids.STU004, ids.STU006], leadId: ids.STU003 });
    assert.equal(added.status, 400, added.text);
  });

  test('that older team takes a section once all its members share one', async () => {
    await into(B, ['STU003']);
    assert.equal((await teamRow('Early birds')).sectionId, null);
    await into(B, ['STU004']);
    assert.equal((await teamRow('Early birds')).sectionId, B);
    assert.equal((await detail(B)).teams[0].name, 'Early birds');
  });
});

describe('one-section teams', () => {
  test('all members must be from the same section', async () => {
    const mixed = await team('Mixed', ['STU001', 'STU005']);
    assert.equal(mixed.status, 400);
    assert.match(mixed.body.message, /one section/);
    const none = await team('Loose', ['STU005']);
    assert.equal(none.status, 400);
    assert.match(none.body.message, /section first/);
    assert.equal((await team('Wrong', ['STU001'], { sectionId: B })).status, 400);
    const made = await team('Orbit', ['STU001', 'STU002'], { sectionId: A });
    assert.equal(made.status, 201, made.text);
    assert.deepEqual(made.body.team.section, { id: A, label: 'Year 2 · Section A' });
    const offered = (await faculty.get(`/api/teams/students?section=${A}`)).body.items.map((p) => p.regId).sort();
    assert.deepEqual(offered, ['STU001', 'STU002', 'STU006']);
    const list = (await faculty.get('/api/teams')).body;
    assert.deepEqual(list.items.find((t) => t.name === 'Orbit').section, { id: A, year: 2, name: 'A' });
    assert.deepEqual(list.sections.map((s) => `${s.year}${s.name}`), ['2A', '2B', '3A']);
  });

  test('a sheet of teams follows the same rule', async () => {
    await into(A, ['STU006']);
    const rows = [
      { row: 2, team: 'Across', regId: 'STU006', lead: 'yes' },
      { row: 3, team: 'Across', regId: 'STU005', lead: '' },
      { row: 4, team: 'Unplaced', regId: 'STU005', lead: 'yes' },
    ];
    const res = await post(faculty, '/api/teams/upload', { dryRun: true, rows });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.teams, 0);
    const reasons = new Map(res.body.skipped.map((s) => [s.row, s.reason]));
    assert.equal(reasons.get(2), 'Members of this team are in different sections');
    assert.match(reasons.get(4), /appears twice|section first/);
    const good = await post(faculty, '/api/teams/upload', { rows: [{ row: 2, team: 'Solo', regId: 'STU006', lead: 'yes' }] });
    assert.equal(good.body.teams, 1);
    assert.equal((await teamRow('Solo')).sectionId, A);
  });

  test('moving a student to another section takes them out of their team and frees their work', async () => {
    const orbit = await teamRow('Orbit');
    const task = await post(faculty, `/api/workspace/${orbit.id}/tasks`, { title: 'Draft', assigneeId: ids.STU001 });
    assert.equal(task.status, 201, task.text);
    const offered = (await faculty.get(`/api/classes/sections/${B}/candidates?search=STU001`)).body.items;
    assert.deepEqual([offered[0].section, offered[0].team.name, offered[0].leavesTeam], ['A', 'Orbit', true]);

    const moved = await into(B, ['STU001']);
    assert.deepEqual([moved.body.added, moved.body.leftTeams], [1, 1]);
    assert.deepEqual(await memberIds(orbit.id), [ids.STU002]);
    assert.equal((await teamRow('Orbit')).leadId, null);
    const [[freed]] = await db.execute('SELECT assignee_id AS who, status FROM team_tasks WHERE team_id = ?', [orbit.id]);
    assert.deepEqual([freed.who, freed.status], [null, 'todo']);
  });

  test('removing a student from a section does the same', async () => {
    const orbit = await teamRow('Orbit');
    const res = await remove(faculty, `/api/classes/sections/${A}/students/${ids.STU002}`);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.students.some((p) => p.regId === 'STU002'), false);
    assert.deepEqual(await memberIds(orbit.id), []);
    assert.equal((await userRow('STU002')).year, 2);
    assert.equal((await remove(faculty, `/api/classes/sections/${A}/students/${ids.STU002}`)).status, 404);
  });
});

describe('accounts', () => {
  test('adding and editing a student with a section', async () => {
    const made = await post(faculty, '/api/students', { regId: 'NEW001', name: 'New One', sectionId: A });
    assert.equal(made.status, 201, made.text);
    assert.deepEqual([made.body.year, made.body.section], [2, 'A']);
    assert.equal((await post(faculty, '/api/students', { regId: 'NEW002', name: 'New Two', year: 3, sectionId: A })).status, 400);
    assert.equal((await post(faculty, '/api/students', { regId: 'NEW002', name: 'New Two', sectionId: 9999 })).status, 400);
    // A new year leaves the old year's section behind.
    const moved = await patch(faculty, `/api/students/${made.body.id}`, { year: 3 });
    assert.deepEqual([moved.body.year, moved.body.section], [3, null]);
    const back = await patch(faculty, `/api/students/${made.body.id}`, { year: 2, sectionId: B });
    assert.deepEqual([back.body.year, back.body.section], [2, 'B']);
    const filtered = (await faculty.get(`/api/students?section=${B}`)).body.items.map((p) => p.regId);
    assert.ok(filtered.includes('NEW001') && filtered.every((r) => ['NEW001', 'STU001', 'STU003', 'STU004'].includes(r)), filtered.join());
    assert.ok((await faculty.get('/api/students?section=none')).body.items.some((p) => p.regId === 'STU002'));
  });

  test('bulk changes say first how many would leave their team', async () => {
    const body = { action: 'update', ids: [ids.STU003, ids.STU006], changes: { year: 3 } };
    const preview = await post(faculty, '/api/students/bulk/preview', body);
    assert.equal(preview.status, 200, preview.text);
    assert.equal(preview.body.leaving, 2);
    const done = await post(faculty, '/api/students/bulk', body);
    assert.deepEqual([done.body.done, done.body.leftTeams], [2, 2]);
    assert.deepEqual(await userRow('STU003'), { year: 3, sectionId: null });
    const placed = await post(faculty, '/api/students/bulk', { action: 'update', ids: [ids.STU003, ids.STU006], changes: { sectionId: A } });
    assert.equal(placed.status, 200, placed.text);
    assert.deepEqual(await userRow('STU003'), { year: 2, sectionId: A });
  });

  test('a class list can name the section', async () => {
    const rows = [
      { row: 2, regId: 'UPL001', name: 'Up One', year: '2', section: 'a' },
      { row: 3, regId: 'UPL002', name: 'Up Two', year: '2', section: 'Q' },
      { row: 4, regId: 'UPL003', name: 'Up Three', year: '', section: 'A' },
      { row: 5, regId: 'UPL004', name: 'Up Four', year: '4', section: '' },
    ];
    const res = await post(faculty, '/api/students/upload', { rows });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.body.accounts.map((a) => [a.regId, a.year, a.section]), [['UPL001', 2, 'A'], ['UPL004', 4, null]]);
    assert.match(res.body.skipped[0].reason, /Year 2 has no section Q/);
    assert.equal(res.body.skipped[1].reason, 'Give the year as well as the section');
  });

  test('only an empty section can be removed', async () => {
    assert.equal((await remove(faculty, `/api/classes/sections/${B}`)).status, 409);
    const spare = (await post(faculty, '/api/classes/sections', { year: 4, name: 'Spare' })).body.id;
    assert.equal((await remove(faculty, `/api/classes/sections/${spare}`)).status, 204);
    assert.equal((await faculty.get(`/api/classes/sections/${spare}`)).status, 404);
  });

  test('a profile shows the section', async () => {
    const mine = (await (await signedIn(app, 'STU001')).get('/api/profile')).body;
    assert.deepEqual([mine.year, mine.section], [2, 'B']);
  });
});
