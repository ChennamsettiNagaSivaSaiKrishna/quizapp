import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { AVATAR_STYLES as CLIENT_STYLES, COLOR_NAMES as CLIENT_COLORS, withStyle } from '../../client/src/avatar/parts.js';
import { AVATAR_COLORS as SERVER_COLORS, AVATAR_STYLES as SERVER_STYLES, readAvatar } from '../src/modules/profile/avatar.js';
import { addUser, post, setup, signedIn } from './helpers.js';

const DEFAULT = 'Start#4821quiz';
let app;
let db;
let faculty;
let student;
const ids = {};

const patch = (agent, path, body) => agent.patch(path).set('X-Quiz-App', '1').send(body);
const del = (agent, path) => agent.delete(path).set('X-Quiz-App', '1');
const bulk = (agent, body, area = 'students') => post(agent, `/api/${area}/bulk`, body);
const login = (regId, password) => post(request(app), '/api/auth/login', { regId, password });

before(async () => {
  ({ app, db } = await setup('quiz_people_test'));
  ids.faculty = await addUser(db, { regId: 'FAC001', role: 'faculty' });
  ids.student = await addUser(db, { regId: 'STU001' });
  faculty = await signedIn(app, 'FAC001');
  student = await signedIn(app, 'STU001');
});
after(() => db.end());

describe('access', () => {
  test('a student is refused everywhere in the people screens', async () => {
    const calls = [
      student.get('/api/students'), student.get('/api/faculty'), student.get('/api/subjects'),
      post(student, '/api/students', { regId: 'HACK001', name: 'x' }),
      post(student, '/api/students/upload', { rows: [{ regId: 'HACK002', name: 'x' }] }),
      bulk(student, { action: 'delete', ids: [ids.faculty] }, 'faculty'),
      patch(student, `/api/students/${ids.student}`, { name: 'Renamed' }),
      del(student, '/api/subjects/1'),
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 403);
  });

  test('an upload bigger than the normal limit is not read before the sign-in check', async () => {
    const rows = Array.from({ length: 3000 }, (_, i) => ({ regId: `BIG${i}`, name: 'x'.repeat(60) }));
    assert.equal((await post(request(app), '/api/students/upload', { rows })).status, 401);
    assert.equal((await post(faculty, '/api/students', { regId: 'BIG1', name: 'x'.repeat(200_000) })).status, 413);
  });
});

describe('subjects', () => {
  test('create, refuse duplicates and blanks, edit and remove', async () => {
    const made = await post(faculty, '/api/subjects', { name: 'Data Structures', code: 'cs201' });
    assert.equal(made.status, 201);
    assert.equal(made.body.code, 'CS201');
    assert.equal((await post(faculty, '/api/subjects', { name: 'data structures' })).status, 409);
    assert.equal((await post(faculty, '/api/subjects', { name: ' ' })).status, 400);
    assert.equal((await patch(faculty, `/api/subjects/${made.body.id}`, { name: 'DSA' })).status, 200);
    assert.equal((await del(faculty, `/api/subjects/${made.body.id}`)).status, 204);
    assert.equal((await del(faculty, `/api/subjects/${made.body.id}`)).status, 404);
  });

  test('there are no departments', async () => {
    assert.equal((await faculty.get('/api/departments')).status, 404);
  });
});

describe('students', () => {
  test('a new student gets the default password and must change it', async () => {
    const res = await post(faculty, '/api/students', { regId: '22cs001', name: '  Riya   Kulkarni ', year: 2, email: 'Riya@Example.com', phone: '98765 43210' });
    assert.equal(res.status, 201);
    assert.deepEqual(
      [res.body.regId, res.body.name, res.body.email, res.body.phone, res.body.year, res.body.mustChangePassword],
      ['22CS001', 'Riya Kulkarni', 'riya@example.com', '9876543210', 2, true],
    );
    assert.equal(res.body.password_hash, undefined);
    ids.riya = res.body.id;
    const signIn = await login('22CS001', DEFAULT);
    assert.equal(signIn.status, 200);
    assert.equal(signIn.body.user.mustChangePassword, true);
  });

  test('bad input and a taken ID are refused', async () => {
    const base = { regId: '22CS002', name: 'A' };
    for (const wrong of [{ regId: 'a b' }, { name: '' }, { year: 9 }, { email: 'nope' }, { phone: '12' }]) {
      assert.equal((await post(faculty, '/api/students', { ...base, ...wrong })).status, 400, JSON.stringify(wrong));
    }
    assert.equal((await post(faculty, '/api/students', { regId: 'fac001', name: 'A' })).status, 409);
  });

  test('search by name, ID and mobile, with % taken literally, and filters', async () => {
    const count = async (query) => (await faculty.get(`/api/students?${query}`)).body.total;
    assert.equal(await count('search=riya'), 1);
    assert.equal(await count('search=22CS'), 1);
    assert.equal(await count('search=98765'), 1);
    assert.equal(await count('search=%25'), 0);
    assert.equal(await count("search=' OR 1=1 --"), 0);
    assert.equal(await count('year=2'), 1);
    assert.equal(await count('year=3'), 0);
    const page = await faculty.get('/api/students?limit=1&page=2');
    assert.equal(page.body.items.length, 1);
    assert.equal(page.body.total, 2);
  });

  test('a faculty account cannot be changed through the student routes', async () => {
    assert.equal((await faculty.get(`/api/students/${ids.faculty}`)).status, 404);
    assert.equal((await patch(faculty, `/api/students/${ids.faculty}`, { name: 'x' })).status, 404);
    assert.equal((await bulk(faculty, { action: 'reset', ids: [ids.faculty] })).status, 404);
  });

  test('reset password ends the session and brings back the default password', async () => {
    const agent = await signedIn(app, 'STU001');
    assert.equal((await bulk(faculty, { action: 'reset', ids: [ids.student] })).status, 200);
    assert.equal((await agent.get('/api/auth/me')).status, 401);
    assert.equal((await login('STU001', 'River7stone')).status, 401);
    assert.equal((await login('STU001', DEFAULT)).status, 200);
  });

  test('deactivating ends the session at once, and reactivating does not revive it', async () => {
    await addUser(db, { regId: 'OFF001' });
    const [[{ id }]] = await db.query("SELECT id FROM users WHERE reg_id = 'OFF001'");
    const agent = await signedIn(app, 'OFF001');
    assert.equal((await patch(faculty, `/api/students/${id}`, { active: false })).status, 200);
    assert.equal((await agent.get('/api/auth/me')).status, 401);
    assert.equal((await patch(faculty, `/api/students/${id}`, { active: true })).status, 200);
    assert.equal((await agent.get('/api/auth/me')).status, 401);
  });

  test('upload creates the good rows and explains the rest', async () => {
    const rows = [
      { regId: '22CS010', name: 'Asha', year: '2', email: 'asha@example.com' },
      { regId: '22CS011', name: 'Bala', year: 2 },
      { regId: '22CS010', name: 'Asha again' },
      { regId: '22CS001', name: 'Already there' },
      { regId: '22CS012', name: 'Chitra', year: 'second' },
      { regId: 'x', name: 'Short' },
      { regId: '22CS013', name: '' },
    ];
    const dry = await post(faculty, '/api/students/upload', { rows, dryRun: true });
    assert.deepEqual([dry.body.ready, dry.body.created, dry.body.skipped.length], [2, 0, 5]);
    assert.equal((await faculty.get('/api/students?search=22CS01')).body.total, 0);

    const res = await post(faculty, '/api/students/upload', { rows });
    assert.equal(res.body.created, 2);
    assert.deepEqual(res.body.skipped.map((s) => s.row), [4, 5, 6, 7, 8]);
    assert.match(res.body.skipped[0].reason, /twice/);
    assert.match(res.body.skipped[1].reason, /already in use/);
    assert.match(res.body.skipped[2].reason, /Year/);
    // What was created comes back with its record id, so it can be corrected straight away.
    assert.deepEqual(res.body.accounts.map((a) => [a.row, a.regId, a.year]), [[2, '22CS010', 2], [3, '22CS011', 2]]);
    const fixed = await patch(faculty, `/api/students/${res.body.accounts[0].id}`, { name: 'Asha Rao', year: 3, phone: '9000000001' });
    assert.deepEqual([fixed.body.name, fixed.body.year, fixed.body.phone, fixed.body.email], ['Asha Rao', 3, '9000000001', 'asha@example.com']);
    assert.equal((await login('22CS011', DEFAULT)).status, 200);
    assert.equal((await post(faculty, '/api/students/upload', { rows: [] })).status, 400);
  });

  test('200 students upload quickly, with one password hash', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ regId: `23EC${String(i).padStart(3, '0')}`, name: `Student ${i}`, year: 1 }));
    const started = Date.now();
    const res = await post(faculty, '/api/students/upload', { rows });
    assert.equal(res.body.created, 200);
    assert.ok(Date.now() - started < 15_000);
    const [[{ hashes }]] = await db.query("SELECT COUNT(DISTINCT password_hash) AS hashes FROM users WHERE reg_id LIKE '23EC%'");
    assert.equal(hashes, 1);
  });

  test('bulk edit and delete show what they touch before doing it', async () => {
    const { body } = await faculty.get('/api/students/ids?search=23EC');
    assert.equal(body.ids.length, 200);

    const preview = await post(faculty, '/api/students/bulk/preview', { action: 'update', ids: body.ids });
    assert.deepEqual([preview.body.count, preview.body.sample.length], [200, 10]);
    assert.equal((await bulk(faculty, { action: 'update', ids: body.ids, changes: {} })).status, 400);
    assert.equal((await bulk(faculty, { action: 'update', ids: body.ids, changes: { role: 'faculty' } })).status, 400);
    assert.equal((await bulk(faculty, { action: 'update', ids: body.ids, changes: { year: 2 } })).body.done, 200);
    assert.equal((await faculty.get('/api/students?search=23EC&year=2')).body.total, 200);

    assert.equal((await bulk(faculty, { action: 'delete', ids: body.ids })).body.done, 200);
    assert.equal((await faculty.get('/api/students?search=23EC')).body.total, 0);
    assert.equal((await faculty.get('/api/students?search=23EC&status=deleted')).body.total, 200);
    assert.equal((await login('23EC000', DEFAULT)).status, 401);
    const again = await post(faculty, '/api/students', { regId: '23EC000', name: 'New' });
    assert.match(again.body.message, /Restore/);

    const [first, ...rest] = body.ids;
    assert.equal((await bulk(faculty, { action: 'restore', ids: [first] })).body.done, 1);
    assert.equal((await login('23EC000', DEFAULT)).status, 200);

    // Erasing needs the typed word, and never touches accounts that are not deleted.
    const gone = await post(faculty, '/api/students/bulk/preview', { action: 'purge', ids: body.ids });
    assert.deepEqual([gone.body.count, gone.body.ignored, gone.body.attempts], [199, 1, 0]);
    assert.equal((await bulk(faculty, { action: 'purge', ids: rest })).status, 400);
    assert.equal((await bulk(faculty, { action: 'purge', ids: body.ids, confirm: 'DELETE' })).body.done, 199);
    assert.equal((await faculty.get(`/api/students/${first}`)).status, 200);
  });
});

describe('faculty accounts', () => {
  test('nobody can delete, deactivate or reset themselves', async () => {
    for (const action of ['delete', 'purge', 'reset']) {
      assert.equal((await bulk(faculty, { action, ids: [ids.faculty], confirm: 'DELETE' }, 'faculty')).status, 409, action);
    }
    assert.equal((await patch(faculty, `/api/faculty/${ids.faculty}`, { active: false })).status, 409);
    assert.equal((await patch(faculty, `/api/faculty/${ids.faculty}`, { regId: 'FAC999' })).status, 409);
    assert.equal((await patch(faculty, `/api/faculty/${ids.faculty}`, { name: 'Head of Dept' })).status, 200);
  });

  test('two faculty removing each other at once leaves one', async () => {
    const made = await post(faculty, '/api/faculty', { regId: 'FAC002', name: 'Second' });
    assert.equal(made.status, 201);
    await db.query("UPDATE users SET must_change_password = 0 WHERE reg_id = 'FAC002'");
    const second = await signedIn(app, 'FAC002', DEFAULT);

    const results = await Promise.all([
      bulk(faculty, { action: 'delete', ids: [made.body.id] }, 'faculty'),
      bulk(second, { action: 'delete', ids: [ids.faculty] }, 'faculty'),
    ]);
    assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => r.status).join());
    const [[{ left }]] = await db.query("SELECT COUNT(*) AS `left` FROM users WHERE role = 'faculty' AND active = 1 AND deleted_at IS NULL");
    assert.equal(left, 1);
  });
});

describe('own profile', () => {
  test('the screens and the server offer the same avatar choices', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(CLIENT_STYLES).map(([id, style]) => [id, style.parts])), SERVER_STYLES);
    assert.deepEqual(CLIENT_COLORS, SERVER_COLORS);
    for (const style of Object.keys(CLIENT_STYLES)) assert.equal(readAvatar(withStyle(style)).style, style);
  });

  test('a person edits only their contact details, avatar and anonymity', async () => {
    await db.query("UPDATE users SET must_change_password = 0 WHERE reg_id = '22CS001'");
    const me = await signedIn(app, '22CS001', DEFAULT);
    const avatar = { style: 'buddy', color: 'teal', eyes: 'glasses', mouth: 'smile', hat: 'cap' };
    const res = await patch(me, '/api/profile', { email: 'new@example.com', phone: '+91 98765-00000', avatar, anonymous: true, name: 'Hacker', role: 'faculty', year: 4 });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.name, res.body.role, res.body.year, res.body.phone, res.body.anonymous], ['Riya Kulkarni', 'student', 2, '+919876500000', true]);
    assert.deepEqual(res.body.avatar, avatar);
    assert.deepEqual((await me.get('/api/auth/me')).body.user.avatar, avatar);

    for (const wrong of [{ avatar: { ...avatar, color: '<script>' } }, { avatar: 'x' }, { avatar: { ...avatar, style: 'toString' } }, { avatar: { style: 'animal', color: 'teal', kind: 'dragon' } }, { anonymous: 'yes' }, { email: 'a@b' }, {}]) {
      assert.equal((await patch(me, '/api/profile', wrong)).status, 400, JSON.stringify(wrong));
    }
    assert.equal((await patch(me, '/api/profile', { avatar: null })).body.avatar, null);
    assert.equal((await request(app).get('/api/profile')).status, 401);
  });
});
