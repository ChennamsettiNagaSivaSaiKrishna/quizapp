import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { day, isOverdue, movesFrom } from '../src/modules/teams/rules.js';
import { addDays, dayOf } from '../src/modules/rewards/rules.js';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let config;
let faculty;
const ids = {};
const agents = {};
// STU001 leads Orbit, STU002 and STU003 are in it. STU004 leads the other team. STU005 and STU006 have none.
const STUDENTS = ['STU001', 'STU002', 'STU003', 'STU004', 'STU005', 'STU006'];
let orbit;
let kestrel;

const patch = (agent, path, body) => agent.patch(path).set('X-Quiz-App', '1').send(body);
const remove = (agent, path) => agent.delete(path).set('X-Quiz-App', '1');
const space = async (agent, teamId) => (await agent.get(`/api/workspace/${teamId}`)).body;
const tasksUrl = (teamId, rest = '') => `/api/workspace/${teamId}/tasks${rest}`;
const move = (regId, taskId, to, note) => post(agents[regId], tasksUrl(orbit, `/${taskId}/move`), { to, note });

async function newTask(agent, fields = {}) {
  const res = await post(agent, tasksUrl(orbit), { title: 'A task', ...fields });
  assert.equal(res.status, 201, res.text);
  return res.body;
}

before(async () => {
  ({ app, db, config } = await setup('quiz_teams_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  for (const regId of STUDENTS) ids[regId] = await addUser(db, { regId });
  faculty = await signedIn(app, 'FAC001');
  for (const regId of STUDENTS) agents[regId] = await signedIn(app, regId);
});
after(() => db.end());

describe('rules', () => {
  test('only a manager can finish work, and only the owner can hand it in', () => {
    assert.deepEqual(movesFrom('todo', { owner: true, manage: false }), ['doing', 'review']);
    assert.deepEqual(movesFrom('review', { owner: true, manage: false }), ['doing']);
    assert.deepEqual(movesFrom('done', { owner: true, manage: false }), []);
    assert.deepEqual(movesFrom('todo', { owner: false, manage: false }), []);
    assert.deepEqual(movesFrom('todo', { owner: false, manage: true }), []);
    assert.deepEqual(movesFrom('review', { owner: false, manage: true }), ['done', 'doing']);
    assert.deepEqual(movesFrom('doing', { owner: true, manage: true }), ['todo', 'review', 'done']);
  });

  test('due days are real days, and work handed in is not late', () => {
    assert.equal(day('2026-12-03'), '2026-12-03');
    assert.equal(day(''), null);
    for (const value of ['2026-02-30', '3 Dec', '2026-13-01', 20261203]) assert.throws(() => day(value), /valid date/, String(value));
    const late = { due: '2026-11-01', status: 'doing' };
    assert.deepEqual([isOverdue(late, '2026-11-02'), isOverdue(late, '2026-11-01'), isOverdue({ ...late, status: 'review' }, '2026-11-02')], [true, false, false]);
  });
});

describe('teams', () => {
  test('faculty make a team with a lead; a student is in one team only', async () => {
    const made = await post(faculty, '/api/teams', { name: 'Orbit', project: 'Seat booking', memberIds: [ids.STU001, ids.STU002, ids.STU003], leadId: ids.STU001 });
    assert.equal(made.status, 201, made.text);
    orbit = made.body.team.id;
    assert.deepEqual([made.body.team.leadId, made.body.members.length, made.body.you.role], [ids.STU001, 3, 'faculty']);
    kestrel = (await post(faculty, '/api/teams', { name: 'Kestrel', memberIds: [ids.STU004], leadId: ids.STU004 })).body.team.id;

    const refusals = [
      [{ name: 'Orbit', memberIds: [ids.STU005], leadId: ids.STU005 }, 409],
      [{ name: 'Banyan', memberIds: [ids.STU002], leadId: ids.STU002 }, 409],
      [{ name: 'Banyan', memberIds: [ids.STU005], leadId: ids.STU006 }, 400],
      [{ name: 'Banyan', memberIds: [], leadId: ids.STU005 }, 400],
      [{ name: '', memberIds: [ids.STU005], leadId: ids.STU005 }, 400],
    ];
    for (const [body, status] of refusals) assert.equal((await post(faculty, '/api/teams', body)).status, status, JSON.stringify(body));
    const [[fac]] = await db.execute("SELECT id FROM users WHERE reg_id = 'FAC001'");
    assert.equal((await post(faculty, '/api/teams', { name: 'Banyan', memberIds: [fac.id], leadId: fac.id })).status, 400);

    const list = (await faculty.get('/api/teams')).body;
    assert.deepEqual(list.items.map((team) => [team.name, team.members, team.total]), [['Kestrel', 1, 0], ['Orbit', 3, 0]]);
    assert.deepEqual([list.students, list.unassigned], [4, 2]);
    const found = (await faculty.get('/api/teams/students?search=stu00')).body.items;
    assert.equal(found.find((s) => s.regId === 'STU002').teamName, 'Orbit');
    assert.equal(found.find((s) => s.regId === 'STU005').teamName, null);
  });

  test('students see their own team and nobody else, and cannot manage teams', async () => {
    assert.equal((await agents.STU005.get('/api/my-team')).body.team, null);
    const lead = (await agents.STU001.get('/api/my-team')).body;
    assert.deepEqual([lead.team.name, lead.you.role, lead.you.manage], ['Orbit', 'lead', true]);
    assert.equal((await agents.STU002.get('/api/my-team')).body.you.role, 'member');
    assert.equal((await agents.STU002.get(`/api/workspace/${kestrel}`)).status, 404);
    assert.equal((await agents.STU004.get(`/api/workspace/${orbit}`)).status, 404);
    assert.equal((await agents.STU005.get(`/api/workspace/${orbit}`)).status, 404);
    assert.equal((await agents.STU001.get('/api/teams')).status, 403);
    assert.equal((await post(agents.STU001, '/api/teams', { name: 'Mine', memberIds: [ids.STU005], leadId: ids.STU005 })).status, 403);
    assert.equal((await faculty.get('/api/my-team')).status, 403);
    assert.equal((await request(app).get(`/api/workspace/${orbit}`)).status, 401);
    // No phone numbers or emails travel with team members.
    assert.deepEqual(Object.keys(lead.members[0]).filter((key) => /mail|phone|password/i.test(key)), []);
  });
});

describe('tasks from a sheet', () => {
  const upload = (rows, extra = {}, agent = faculty) => post(agent, '/api/teams/tasks/upload', { rows, ...extra });
  const titles = async (teamId) => (await space(faculty, teamId)).tasks.map((task) => task.title).sort();

  test('only faculty may, and a check writes nothing', async () => {
    await post(faculty, `/api/workspace/${orbit}/milestones`, { title: 'Review one' });
    const rows = [
      { row: 2, team: 'orbit', title: 'Sheet: design', regId: 'stu002', due: '2030-01-05', priority: 'High', details: 'Draw it', milestone: 'review ONE' },
      { row: 3, team: 'Kestrel', title: 'Sheet: design' },
      { row: 4, team: 'Nobody', title: 'x' },
      { row: 5, team: 'Orbit', title: '' },
      { row: 6, team: 'Orbit', title: 'x', regId: 'STU004' },
      { row: 7, team: 'Orbit', title: 'x', due: '5 Jan' },
      { row: 8, team: 'Orbit', title: 'x', priority: 'urgent' },
      { row: 9, team: 'Kestrel', title: 'x', milestone: 'Review one' },
      { row: 10, team: 'ORBIT', title: 'sheet: DESIGN', regId: 'STU002' },
      { row: 11, team: '', title: 'x' },
    ];
    assert.equal((await upload(rows, { dryRun: true }, agents.STU001)).status, 403, 'a team lead');
    assert.equal((await upload(rows, {}, agents.STU002)).status, 403);
    assert.equal((await upload([], { dryRun: true })).status, 400);
    const before = [await titles(orbit), await titles(kestrel)];

    const checked = await upload(rows, { dryRun: true });
    assert.equal(checked.status, 200, checked.text);
    assert.deepEqual(checked.body.ready.map((r) => [r.row, r.team, r.assignee, r.priority, r.due]),
      [[2, 'Orbit', 'Test STU002', 'high', '2030-01-05'], [3, 'Kestrel', null, 'normal', null]]);
    assert.deepEqual(checked.body.skipped.map((r) => r.row), [4, 5, 6, 7, 8, 9, 10, 11]);
    assert.match(checked.body.skipped[2].reason, /STU004 is not in Orbit/);
    assert.match(checked.body.skipped[6].reason, /same task as row 2/);
    assert.deepEqual([await titles(orbit), await titles(kestrel)], before);

    const added = await upload(rows);
    assert.equal(added.body.created, 2, added.text);
    const made = (await space(faculty, orbit)).tasks.find((task) => task.title === 'Sheet: design');
    const detail = (await faculty.get(tasksUrl(orbit, `/${made.id}`))).body;
    assert.deepEqual([detail.details, detail.assigneeId, detail.priority, detail.due, detail.status], ['Draw it', ids.STU002, 'high', '2030-01-05', 'todo']);
    assert.ok(detail.milestoneId);
    assert.equal((await upload(rows)).body.created, 0, 'the same sheet again adds nothing');
  });

  test('opened from a team, a blank team means that one and other teams are refused', async () => {
    const rows = [{ row: 2, title: 'From the team page' }, { row: 3, team: 'Kestrel', title: 'Elsewhere' }];
    const res = await upload(rows, { teamId: orbit });
    assert.equal(res.body.created, 1, res.text);
    assert.deepEqual(res.body.skipped.map((r) => r.row), [3]);
    assert.ok((await titles(orbit)).includes('From the team page'));
    assert.ok(!(await titles(kestrel)).includes('Elsewhere'));
    assert.equal((await upload(rows, { teamId: 999999 })).status, 404);
    await db.execute("DELETE FROM team_tasks WHERE title IN ('From the team page', 'Sheet: design')");
    await db.execute("DELETE FROM team_milestones WHERE title = 'Review one'");
  });
});

describe('tasks', () => {
  let task;

  test('the lead and faculty assign; a member cannot', async () => {
    task = await newTask(agents.STU001, { title: 'Draw the seat map', assigneeId: ids.STU002, priority: 'high', details: 'Two floors.\nKeep it simple.' });
    assert.deepEqual([task.status, task.assigneeId, task.priority, task.moves], ['todo', ids.STU002, 'high', []]);
    await newTask(faculty, { title: 'Email reminder', assigneeId: ids.STU003 });
    assert.equal((await post(agents.STU002, tasksUrl(orbit), { title: 'Mine' })).status, 403);
    assert.equal((await post(agents.STU004, tasksUrl(orbit), { title: 'Theirs' })).status, 404);
    for (const body of [{ title: 'x', assigneeId: ids.STU004 }, { title: 'x', priority: 'urgent' }, { title: 'x', due: '2026-02-30' }, { title: '' }, { title: 'x', milestoneId: 999 }]) {
      assert.equal((await post(agents.STU001, tasksUrl(orbit), body)).status, 400, JSON.stringify(body));
    }
    // A task of another team cannot be reached through your own.
    assert.equal((await agents.STU004.get(tasksUrl(kestrel, `/${task.id}`))).status, 404);
  });

  test('a member hands work in and only a manager marks it done', async () => {
    assert.equal((await move('STU003', task.id, 'doing')).status, 403);
    assert.equal((await move('STU002', task.id, 'doing')).body.status, 'doing');
    assert.equal((await move('STU002', task.id, 'done')).status, 409);
    assert.equal((await move('STU001', task.id, 'done')).status, 409, 'not before it is sent for review');
    const sent = await move('STU002', task.id, 'review', 'Code on the branch');
    assert.deepEqual([sent.body.status, sent.body.submitNote], ['review', 'Code on the branch']);
    assert.equal((await move('STU001', task.id, 'doing')).status, 400, 'sending back needs a reason');
    const back = await move('STU001', task.id, 'doing', 'Add the second floor');
    assert.equal(back.body.status, 'doing');
    assert.deepEqual(back.body.thread.map((c) => [c.kind, c.body]), [['back', 'Add the second floor']]);
    await move('STU002', task.id, 'review');
    const done = await move('STU001', task.id, 'done');
    assert.equal(done.body.status, 'done');
    assert.ok(done.body.doneAt);
    assert.equal((await move('STU002', task.id, 'doing')).status, 409);
    assert.equal((await move('STU001', task.id, 'nowhere')).status, 400);
  });

  test("a lead's own task can be finished by the lead", async () => {
    const own = await newTask(agents.STU001, { assigneeId: ids.STU001 });
    assert.deepEqual(own.moves, ['doing', 'review', 'done']);
    assert.equal((await move('STU001', own.id, 'done')).body.status, 'done');
  });

  test('blocked work is flagged, with the reason, until cleared', async () => {
    const stuck = await newTask(agents.STU001, { title: 'Load the plan', assigneeId: ids.STU002 });
    const block = (regId, reason) => post(agents[regId], tasksUrl(orbit, `/${stuck.id}/block`), { reason });
    assert.equal((await block('STU003', 'x')).status, 403);
    assert.equal((await block('STU002', '')).status, 400);
    assert.equal((await block('STU002', 'No access to the file')).body.blocked, 'No access to the file');
    const seen = await space(agents.STU001, orbit);
    assert.equal(seen.progress.blocked, 1);
    assert.equal(seen.members.find((m) => m.id === ids.STU002).blocked, 1);
    assert.equal((await block('STU003', null)).status, 403);
    assert.equal((await block('STU001', null)).body.blocked, null);
  });

  test('anyone in the team can comment, and overdue work is counted by the college date', async () => {
    const today = dayOf(new Date(), config.timeZone);
    const late = await newTask(agents.STU001, { title: 'Late one', assigneeId: ids.STU002, due: addDays(today, -1) });
    await newTask(agents.STU001, { title: 'Due today', assigneeId: ids.STU002, due: today });
    assert.equal(late.overdue, true);
    const said = await post(agents.STU003, tasksUrl(orbit, `/${late.id}/comments`), { body: 'I can help' });
    assert.equal(said.status, 201);
    assert.deepEqual(said.body.thread.map((c) => [c.body, c.mine, c.faculty]), [['I can help', true, false]]);
    assert.equal((await post(agents.STU004, tasksUrl(orbit, `/${late.id}/comments`), { body: 'hello' })).status, 404);
    assert.equal((await post(agents.STU003, tasksUrl(orbit, `/${late.id}/comments`), { body: '  ' })).status, 400);
    const seen = await space(agents.STU002, orbit);
    assert.equal(seen.progress.overdue, 1);
    assert.equal(seen.tasks.find((t) => t.id === late.id).comments, 1);
    const listed = (await faculty.get('/api/teams')).body.items.find((t) => t.id === orbit);
    assert.equal(listed.overdue, 1);
  });

  test('editing and removing are for managers; giving a task to someone else starts it again', async () => {
    const made = await newTask(agents.STU001, { title: 'Sign-in screen', assigneeId: ids.STU002 });
    await move('STU002', made.id, 'doing');
    const url = tasksUrl(orbit, `/${made.id}`);
    assert.equal((await patch(agents.STU002, url, { title: 'x' })).status, 403);
    assert.equal((await remove(agents.STU002, url)).status, 403);
    assert.equal((await patch(agents.STU001, url, { title: 'Sign-in', assigneeId: ids.STU002 })).body.status, 'doing');
    const given = await patch(agents.STU001, url, { title: 'Sign-in', assigneeId: ids.STU003 });
    assert.deepEqual([given.body.status, given.body.assigneeId], ['todo', ids.STU003]);
    assert.equal((await remove(agents.STU001, url)).status, 204);
    assert.equal((await agents.STU001.get(url)).status, 404);
  });

  test('milestones count their tasks', async () => {
    const url = `/api/workspace/${orbit}/milestones`;
    assert.equal((await post(agents.STU002, url, { title: 'Mine' })).status, 403);
    const made = await post(agents.STU001, url, { title: 'Booking screens', due: '2026-12-03' });
    assert.equal(made.status, 201, made.text);
    const [milestone] = made.body.milestones;
    await newTask(agents.STU001, { milestoneId: milestone.id, assigneeId: ids.STU003 });
    const counted = (await space(faculty, orbit)).milestones[0];
    assert.deepEqual([counted.title, counted.due, counted.total, counted.done], ['Booking screens', '2026-12-03', 1, 0]);
    assert.equal((await patch(agents.STU001, `${url}/${milestone.id}`, { title: 'Screens' })).body.milestones[0].title, 'Screens');
    // Another team's milestone cannot be changed through your own team.
    assert.equal((await remove(agents.STU004, `/api/workspace/${kestrel}/milestones/${milestone.id}`)).status, 404);
    const gone = await remove(faculty, `${url}/${milestone.id}`);
    assert.deepEqual(gone.body.milestones, []);
    assert.ok(gone.body.tasks.every((item) => item.milestoneId === null));
  });
});

describe('changing teams', () => {
  test('unfinished work of someone who leaves goes back to not assigned; finished work keeps the name', async () => {
    const open = await newTask(agents.STU001, { title: 'Open work', assigneeId: ids.STU003 });
    const finished = await newTask(agents.STU001, { title: 'Finished work', assigneeId: ids.STU003 });
    await move('STU003', finished.id, 'review');
    await move('STU001', finished.id, 'done');
    const changed = await patch(faculty, `/api/teams/${orbit}`, { name: 'Orbit', project: 'Seat booking', memberIds: [ids.STU001, ids.STU002, ids.STU005], leadId: ids.STU002 });
    assert.equal(changed.status, 200, changed.text);
    const byId = new Map(changed.body.tasks.map((t) => [t.id, t]));
    assert.deepEqual([byId.get(open.id).assigneeId, byId.get(open.id).assigneeName], [null, null]);
    assert.deepEqual([byId.get(finished.id).assigneeId, byId.get(finished.id).assigneeName], [null, 'Test STU003']);
    // The old lead is now an ordinary member, and the one who left sees nothing.
    assert.equal((await agents.STU001.get('/api/my-team')).body.you.role, 'member');
    assert.equal((await agents.STU003.get('/api/my-team')).body.team, null);
    assert.equal((await post(agents.STU001, tasksUrl(orbit), { title: 'x' })).status, 403);
    assert.equal((await agents.STU003.get(`/api/workspace/${orbit}`)).status, 404);
  });

  test('teams from a sheet: bad rows are explained and each team needs one lead', async () => {
    const rows = [
      { row: 2, team: 'Banyan', project: 'Attendance', regId: 'STU006', lead: 'Yes' },
      { row: 3, team: 'Banyan', regId: 'stu003', lead: '' },
      { row: 4, team: 'Banyan', regId: 'STU999', lead: '' },
      { row: 5, team: 'Banyan', regId: 'STU001', lead: '' },
      { row: 6, team: 'orbit', regId: 'STU006', lead: 'yes' },
    ];
    const check = await post(faculty, '/api/teams/upload', { dryRun: true, rows });
    assert.equal(check.status, 200, check.text);
    assert.deepEqual([check.body.teams, check.body.ready, check.body.created], [1, [2, 3], []]);
    assert.deepEqual(check.body.skipped.map((s) => s.row), [4, 5, 6]);
    const noLead = await post(faculty, '/api/teams/upload', { dryRun: true, rows: [{ row: 2, team: 'Cedar', regId: 'STU003' }] });
    assert.match(noLead.body.skipped[0].reason, /lead/);

    const made = await post(faculty, '/api/teams/upload', { dryRun: false, rows });
    assert.deepEqual(made.body.created, [2, 3]);
    const banyan = (await agents.STU006.get('/api/my-team')).body;
    assert.deepEqual([banyan.team.name, banyan.team.project, banyan.you.role, banyan.members.length], ['Banyan', 'Attendance', 'lead', 2]);
    assert.equal((await post(agents.STU001, '/api/teams/upload', { rows })).status, 403);
  });

  test('the report has one row per member, and removing a team takes its work with it', async () => {
    const report = (await faculty.get('/api/teams/report')).body.rows;
    assert.deepEqual(report.filter((row) => row.team === 'Orbit').map((row) => row.regId), ['STU001', 'STU002', 'STU005']);
    assert.equal((await remove(agents.STU002, `/api/teams/${orbit}`)).status, 403);
    assert.equal((await remove(faculty, `/api/teams/${orbit}`)).status, 204);
    assert.equal((await remove(faculty, `/api/teams/${orbit}`)).status, 404);
    for (const table of ['team_tasks', 'team_comments', 'team_milestones']) {
      const [[row]] = await db.query(`SELECT COUNT(*) AS n FROM ${table}`);
      assert.equal(Number(row.n), 0, table);
    }
    assert.equal((await agents.STU002.get('/api/my-team')).body.team, null);
  });

  test('erasing a student takes them out of their team', async () => {
    assert.equal((await post(faculty, '/api/students/bulk', { action: 'delete', ids: [ids.STU004] })).status, 200);
    assert.equal((await faculty.get('/api/teams')).body.items.find((t) => t.id === kestrel).members, 0);
    assert.equal((await post(faculty, '/api/students/bulk', { action: 'purge', ids: [ids.STU004], confirm: 'DELETE' })).status, 200);
    const [[row]] = await db.execute('SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?', [kestrel]);
    assert.equal(Number(row.n), 0);
  });
});
