import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { readFile, TEAM_BYTES, webAddress, weekOf } from '../src/modules/teams/learning.rules.js';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let config;
let faculty;
const ids = {};
const agents = {};
// STU001 leads Orbit with STU002 and STU003. STU004 leads another team.
const STUDENTS = ['STU001', 'STU002', 'STU003', 'STU004'];
let orbit;
let kestrel;

const patch = (agent, path, body) => agent.patch(path).set('X-Quiz-App', '1').send(body);
const put = (agent, path, body) => agent.put(path).set('X-Quiz-App', '1').send(body);
const remove = (agent, path) => agent.delete(path).set('X-Quiz-App', '1');
const url = (rest, team = orbit) => `/api/workspace/${team}${rest}`;
const space = async (agent, team = orbit) => (await agent.get(url('', team))).body;
const upload = (agent, name, data, team = orbit) => agent.post(url(`/resources/file?name=${encodeURIComponent(name)}`, team))
  .set('X-Quiz-App', '1').set('Content-Type', 'application/octet-stream').send(data);
const PDF = Buffer.from('%PDF-1.7\nsample');

before(async () => {
  ({ app, db, config } = await setup('quiz_learning_test'));
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  for (const regId of STUDENTS) ids[regId] = await addUser(db, { regId });
  faculty = await signedIn(app, 'FAC001');
  for (const regId of STUDENTS) agents[regId] = await signedIn(app, regId);
  orbit = (await post(faculty, '/api/teams', { name: 'Orbit', memberIds: [ids.STU001, ids.STU002, ids.STU003], leadId: ids.STU001 })).body.team.id;
  kestrel = (await post(faculty, '/api/teams', { name: 'Kestrel', memberIds: [ids.STU004], leadId: ids.STU004 })).body.team.id;
});
after(() => db.end());

describe('rules', () => {
  test('only web addresses are links', () => {
    assert.equal(webAddress('github.com/orbit/booking'), 'https://github.com/orbit/booking');
    assert.equal(webAddress(' http://example.com/a '), 'http://example.com/a');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', 'nonsense', 'https://user:pass@example.com', '']) {
      assert.throws(() => webAddress(bad), undefined, bad);
    }
  });

  test('a file is what its content says, and its name cannot leave the folder', () => {
    assert.deepEqual(readFile('Notes.PDF', PDF), { fileName: 'Notes.pdf', ext: 'pdf', bytes: PDF.length });
    assert.equal(readFile('..\\..\\evil/name.txt', Buffer.from('hi')).fileName, 'name.txt');
    assert.throws(() => readFile('page.html', Buffer.from('<p>')), /Choose one of/);
    assert.throws(() => readFile('run.exe', Buffer.from('MZ')), /Choose one of/);
    assert.throws(() => readFile('fake.pdf', Buffer.from('<script>')), /not really/);
    assert.throws(() => readFile('binary.txt', Buffer.from([1, 0, 2])), /not really/);
    assert.throws(() => readFile('empty.txt', Buffer.alloc(0)), /empty/);
    assert.throws(() => readFile('noextension', PDF), /Choose one of/);
  });

  test('a week starts on Monday', () => {
    assert.deepEqual(['2026-11-23', '2026-11-28', '2026-11-29', '2026-11-30'].map(weekOf), ['2026-11-23', '2026-11-23', '2026-11-23', '2026-11-30']);
  });
});

describe('topics', () => {
  let topic;

  test('the lead or faculty make a topic and pick learners', async () => {
    const body = { title: 'How sign-in works', details: 'We need it for the booking page.', links: ['example.com/jwt', ''], due: '2030-01-10', learnerIds: [ids.STU002, ids.STU003] };
    assert.equal((await post(agents.STU002, url('/topics'), body)).status, 403);
    assert.equal((await post(agents.STU004, url('/topics'), body)).status, 404);
    const made = await post(agents.STU001, url('/topics'), body);
    assert.equal(made.status, 201, made.text);
    [topic] = made.body.topics;
    assert.deepEqual([topic.links, topic.learnt, topic.total, topic.mine], [['https://example.com/jwt'], 0, 2, false]);
    for (const change of [{ learnerIds: [] }, { learnerIds: [ids.STU004] }, { links: ['javascript:alert(1)'] }, { title: '' }, { links: Array(6).fill('example.com') }]) {
      assert.equal((await post(agents.STU001, url('/topics'), { ...body, ...change })).status, 400, JSON.stringify(change));
    }
    assert.equal((await post(faculty, url('/topics'), { title: 'Git', learnerIds: [ids.STU001] })).status, 201);
  });

  test('only a learner says they learnt it, and what', async () => {
    const mark = (regId, body) => post(agents[regId], url(`/topics/${topic.id}/learnt`), body);
    assert.equal((await mark('STU001', { learnt: true, note: 'x' })).status, 403);
    assert.equal((await mark('STU002', { learnt: true })).status, 400);
    assert.equal((await post(faculty, url(`/topics/${topic.id}/learnt`), { learnt: true, note: 'x' })).status, 403);
    const done = await mark('STU002', { learnt: true, note: 'A token is signed by the server.' });
    assert.equal(done.status, 200, done.text);
    const seen = done.body.topics.find((t) => t.id === topic.id);
    assert.deepEqual([seen.learnt, seen.iLearnt, seen.myNote], [1, true, 'A token is signed by the server.']);
    assert.deepEqual(done.body.members.find((m) => m.id === ids.STU002).topics, { learnt: 1, total: 1 });
    assert.equal((await mark('STU002', { learnt: false })).body.topics.find((t) => t.id === topic.id).learnt, 0);
    await mark('STU002', { learnt: true, note: 'A token is signed by the server.' });
  });

  test('changing learners keeps what stayers wrote; another team cannot touch it', async () => {
    const changed = await patch(agents.STU001, url(`/topics/${topic.id}`), { title: 'Sign-in', learnerIds: [ids.STU002, ids.STU001] });
    assert.equal(changed.status, 200, changed.text);
    const seen = changed.body.topics.find((t) => t.id === topic.id);
    assert.deepEqual([seen.title, seen.total, seen.learnt], ['Sign-in', 2, 1]);
    assert.equal((await remove(agents.STU004, url(`/topics/${topic.id}`, kestrel))).status, 404);
    assert.equal((await remove(agents.STU002, url(`/topics/${topic.id}`))).status, 403);
  });
});

describe('resources', () => {
  test('any member adds links; the lead pins; people remove only their own', async () => {
    const added = await post(agents.STU002, url('/resources/link'), { url: 'github.com/orbit/booking', title: 'Source code' });
    assert.equal(added.status, 201, added.text);
    const [link] = added.body.resources;
    assert.deepEqual([link.kind, link.url, link.title, link.canRemove], ['link', 'https://github.com/orbit/booking', 'Source code', true]);
    assert.equal((await post(agents.STU002, url('/resources/link'), { url: 'javascript:alert(1)' })).status, 400);
    assert.equal((await post(agents.STU004, url('/resources/link'), { url: 'example.com' })).status, 404);
    assert.equal((await patch(agents.STU002, url(`/resources/${link.id}`), { pinned: true })).status, 403);
    assert.equal((await patch(agents.STU001, url(`/resources/${link.id}`), { pinned: true })).body.resources[0].pinned, true);
    assert.equal((await space(agents.STU003)).resources[0].canRemove, false);
    assert.equal((await remove(agents.STU003, url(`/resources/${link.id}`))).status, 403);
    assert.deepEqual((await remove(agents.STU001, url(`/resources/${link.id}`))).body.resources, []);
  });

  test('a file is kept under our own name and only downloads, for this team alone', async () => {
    const added = await upload(agents.STU002, 'Problem statement.pdf', PDF);
    assert.equal(added.status, 201, added.text);
    const [file] = added.body.resources;
    assert.deepEqual([file.kind, file.title, file.fileName, file.bytes], ['file', 'Problem statement.pdf', 'Problem statement.pdf', PDF.length]);
    assert.equal(added.body.storage.used, PDF.length);
    const [stored] = readdirSync(config.fileDir);
    assert.match(stored, new RegExp(`^${orbit}-\\d+-[0-9a-f]{12}\\.pdf$`));
    assert.deepEqual(readFileSync(join(config.fileDir, stored)), PDF);

    const got = await agents.STU003.get(url(`/resources/${file.id}/file`));
    assert.equal(got.status, 200);
    assert.match(got.headers['content-disposition'], /^attachment; filename="Problem statement\.pdf"/);
    assert.equal(got.headers['content-type'], 'application/octet-stream');
    assert.equal((await agents.STU004.get(url(`/resources/${file.id}/file`))).status, 404);
    assert.equal((await agents.STU004.get(url(`/resources/${file.id}/file`, kestrel))).status, 404);

    assert.equal((await upload(agents.STU002, 'page.html', Buffer.from('<p>'))).status, 400);
    assert.equal((await upload(agents.STU002, 'fake.png', Buffer.from('not a picture'))).status, 400);
    assert.equal((await upload(agents.STU004, 'x.pdf', PDF)).status, 404);
    assert.equal(readdirSync(config.fileDir).length, 1, 'a refused file leaves nothing on disk');

    assert.equal((await remove(agents.STU002, url(`/resources/${file.id}`))).status, 200);
    assert.equal(readdirSync(config.fileDir).length, 0);
  });

  test('one file is at most 5 MB and a team at most 25 MB', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024, 'a');
    assert.equal((await upload(agents.STU001, 'big.txt', Buffer.concat([big, Buffer.from('a')]))).status, 400);
    assert.equal((await upload(agents.STU001, 'huge.txt', Buffer.alloc(6 * 1024 * 1024, 'a'))).status, 413);
    for (let i = 0; i < TEAM_BYTES / big.length; i += 1) assert.equal((await upload(agents.STU001, `part${i}.txt`, big)).status, 201);
    const full = await upload(agents.STU001, 'one-more.txt', Buffer.from('a'));
    assert.deepEqual([full.status, /25 MB/.test(full.body.message)], [409, true]);
    assert.equal(readdirSync(config.fileDir).length, 5);
    // A link takes no space.
    assert.equal((await post(agents.STU001, url('/resources/link'), { url: 'example.com' })).status, 201);
  });
});

describe('weekly updates', () => {
  test('members post one a week, which replaces itself; faculty cannot post', async () => {
    const send = (agent, body) => put(agent, url('/update'), body);
    assert.equal((await send(agents.STU002, { done: 'Sketched', next: '' })).status, 400);
    assert.equal((await send(faculty, { done: 'x', next: 'y' })).status, 403);
    assert.equal((await send(agents.STU004, { done: 'x', next: 'y' })).status, 404);
    assert.equal((await send(agents.STU002, { done: 'Sketched', next: 'Sign-in' })).status, 200);
    const again = await send(agents.STU002, { done: 'Sketched the screens', next: 'Sign-in', blocked: 'No server yet' });
    assert.equal(again.body.updates.length, 1);
    assert.deepEqual([again.body.updates[0].done, again.body.updates[0].thisWeek, again.body.updates[0].mine], ['Sketched the screens', true, true]);
    const member = again.body.members.find((m) => m.id === ids.STU002);
    assert.deepEqual([member.updatedDaysAgo, member.weekBlocked], [0, 'No server yet']);
  });

  test('a team that has gone quiet for more than a week is flagged for faculty', async () => {
    let items = (await faculty.get('/api/teams')).body.items;
    assert.deepEqual(items.find((t) => t.id === orbit).quietDays, null);
    assert.equal(items.find((t) => t.id === kestrel).quietDays, null, 'a new team is not quiet yet');
    await db.execute('UPDATE teams SET created_at = UTC_TIMESTAMP() - INTERVAL 20 DAY');
    await db.execute('UPDATE team_updates SET posted_at = UTC_TIMESTAMP() - INTERVAL 9 DAY');
    items = (await faculty.get('/api/teams')).body.items;
    const quiet = items.find((t) => t.id === orbit);
    assert.ok(quiet.quietDays >= 8 && quiet.quietDays <= 10, JSON.stringify(quiet));
    assert.ok(items.find((t) => t.id === kestrel).quietDays >= 19);
    const row = (await faculty.get('/api/teams/report')).body.rows.find((r) => r.regId === 'STU002');
    assert.deepEqual([row.topics, row.learnt], [1, 1]);
    assert.match(row.lastUpdate, /^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('leaving and removing', () => {
  test('a member who leaves keeps finished learning only, and removing the team removes its files', async () => {
    await post(faculty, url('/topics'), { title: 'Unfinished', learnerIds: [ids.STU002, ids.STU003] });
    const changed = await patch(faculty, `/api/teams/${orbit}`, { name: 'Orbit', memberIds: [ids.STU001, ids.STU003], leadId: ids.STU001 });
    assert.equal(changed.status, 200, changed.text);
    const open = changed.body.topics.find((t) => t.title === 'Unfinished');
    assert.deepEqual(open.learners.map((l) => l.id), [ids.STU003]);
    const kept = changed.body.topics.find((t) => t.title === 'Sign-in');
    assert.ok(kept.learners.some((l) => l.id === ids.STU002 && l.learnt));
    assert.equal(kept.total, 1);

    assert.ok(readdirSync(config.fileDir).length > 0);
    assert.equal((await remove(faculty, `/api/teams/${orbit}`)).status, 204);
    assert.equal(readdirSync(config.fileDir).length, 0);
    for (const table of ['team_topics', 'team_topic_learners', 'team_resources', 'team_updates']) {
      const [[row]] = await db.query(`SELECT COUNT(*) AS n FROM ${table}`);
      assert.equal(Number(row.n), 0, table);
    }
  });

  test('times the database fills in itself are in UTC', async () => {
    await db.execute("INSERT INTO teams (name) VALUES ('Clock')");
    const [[row]] = await db.query("SELECT TIMESTAMPDIFF(SECOND, created_at, UTC_TIMESTAMP()) AS gap FROM teams WHERE name = 'Clock'");
    assert.ok(Math.abs(Number(row.gap)) < 60, String(row.gap));
  });
});
