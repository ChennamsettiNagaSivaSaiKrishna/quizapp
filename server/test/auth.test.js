import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { addUser, post, SECRET, setup, signedIn } from './helpers.js';

let app;
let db;
const ids = {};
const cookieOf = (res) => res.headers['set-cookie'].find((c) => c.startsWith('quiz_session=')).split(';')[0];

before(async () => {
  ({ app, db } = await setup('quiz_auth_test'));
  ids.faculty = await addUser(db, { regId: 'FAC001', role: 'faculty' });
  ids.student = await addUser(db, { regId: 'STU001' });
  await addUser(db, { regId: 'NEW001', mustChange: 1 });
  await addUser(db, { regId: 'LOCK001' });
  await addUser(db, { regId: 'STU002' });
});
after(() => db.end());

describe('sign in', () => {
  test('works, ignores ID case, and sets a protected cookie', async () => {
    const res = await post(request(app), '/api/auth/login', { regId: ' stu001 ', password: 'River7stone' });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'student');
    assert.equal(res.body.user.password_hash, undefined);
    assert.equal(res.body.token, undefined);
    assert.match(res.headers['set-cookie'][0], /HttpOnly/);
    assert.match(res.headers['set-cookie'][0], /SameSite=Strict/);
    assert.equal(res.headers['cache-control'], 'no-store');
  });

  test('wrong password and unknown ID give the same answer', async () => {
    const wrong = await post(request(app), '/api/auth/login', { regId: 'STU001', password: 'nope12345' });
    const unknown = await post(request(app), '/api/auth/login', { regId: 'NOBODY99', password: 'nope12345' });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
  });

  test('refuses injection-like and malformed input', async () => {
    for (const body of [{ regId: "' OR 1=1 --", password: 'x' }, { regId: ['STU001'], password: 'x' }, { regId: 'STU001' }, {}]) {
      const res = await post(request(app), '/api/auth/login', body);
      assert.ok([400, 401].includes(res.status), `${JSON.stringify(body)} -> ${res.status}`);
    }
    const broken = await request(app).post('/api/auth/login').set('X-Quiz-App', '1').type('json').send('{bad');
    assert.equal(broken.status, 400);
  });

  test('refuses a POST without the app header (cross-site forgery)', async () => {
    const res = await request(app).post('/api/auth/login').send({ regId: 'STU001', password: 'River7stone' });
    assert.equal(res.status, 403);
  });

  test('ten failures lock that account for this address, even with the right password', async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await post(request(app), '/api/auth/login', { regId: 'LOCK001', password: `wrong${i}abc` });
      assert.equal(res.status, 401);
    }
    const locked = await post(request(app), '/api/auth/login', { regId: 'LOCK001', password: 'River7stone' });
    assert.equal(locked.status, 429);
    assert.ok(Number(locked.headers['retry-after']) > 0);
    // Another student on the same address is not affected.
    await signedIn(app, 'STU002');
  });

  test('successful sign-ins are never throttled', async () => {
    for (let i = 0; i < 12; i += 1) await signedIn(app, 'STU001');
  });

  test('parallel guesses cannot exceed the limit', async () => {
    const replies = await Promise.all(
      Array.from({ length: 30 }, (_, i) => post(request(app), '/api/auth/login', { regId: 'GHOST001', password: `guess${i}abc` })),
    );
    assert.ok(replies.filter((r) => r.status === 401).length <= 10);
    assert.ok(replies.some((r) => r.status === 429));
  });
});

describe('roles', () => {
  test('signed out requests are refused', async () => {
    for (const path of ['/api/auth/me', '/api/students', '/api/my-quizzes']) {
      assert.equal((await request(app).get(path)).status, 401, path);
    }
  });

  test('a student cannot reach faculty areas and faculty cannot reach student areas', async () => {
    const student = await signedIn(app, 'STU001');
    const faculty = await signedIn(app, 'FAC001');
    for (const area of ['students', 'faculty', 'subjects', 'quizzes', 'reports', 'settings', 'proctoring']) {
      assert.equal((await student.get(`/api/${area}`)).status, 403, area);
    }
    for (const area of ['my-quizzes', 'attempts', 'achievements']) {
      assert.equal((await faculty.get(`/api/${area}`)).status, 403, area);
    }
    // The allowed role gets past the guard.
    assert.equal((await faculty.get('/api/students')).status, 200);
    assert.equal((await faculty.get('/api/settings')).status, 200);
    assert.equal((await faculty.get('/api/settings/nothing')).status, 404);
  });
});

describe('tokens', () => {
  const me = (cookie) => request(app).get('/api/auth/me').set('Cookie', cookie);

  test('tampered, foreign-key, unsigned and expired tokens are refused', async () => {
    const good = cookieOf(await post(request(app), '/api/auth/login', { regId: 'STU001', password: 'River7stone' }));
    assert.equal((await me(good)).status, 200);
    const [header, payload, signature] = good.split('=')[1].split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    const swapped = Buffer.from(JSON.stringify({ ...claims, sub: String(ids.faculty) })).toString('base64url');
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${swapped}.`;
    const bad = [
      `${header}.${swapped}.${signature}`,
      none,
      jwt.sign({ sub: String(ids.faculty), tv: 0 }, 'some-other-secret-that-is-long-enough-123'),
      jwt.sign({ sub: String(ids.student), tv: 0, exp: 1 }, SECRET),
      jwt.sign({ sub: String(ids.student), tv: 7 }, SECRET),
    ];
    for (const token of bad) assert.equal((await me(`quiz_session=${token}`)).status, 401);
  });

  test('deactivating an account ends its session within seconds', async () => {
    const id = await addUser(db, { regId: 'GONE001' });
    const agent = await signedIn(app, 'GONE001');
    assert.equal((await agent.get('/api/auth/me')).status, 200);
    await db.execute('UPDATE users SET active = 0 WHERE id = ?', [id]);
    await new Promise((done) => setTimeout(done, 5200));
    assert.equal((await agent.get('/api/auth/me')).status, 401);
  });

  test('sign out clears the cookie', async () => {
    const agent = await signedIn(app, 'STU001');
    assert.equal((await post(agent, '/api/auth/logout')).status, 204);
    assert.equal((await agent.get('/api/auth/me')).status, 401);
  });
});

describe('first password change', () => {
  const change = (agent, currentPassword, newPassword) => post(agent, '/api/auth/change-password', { currentPassword, newPassword });

  test('only the change works until done; then other sessions end', async () => {
    const first = await signedIn(app, 'NEW001');
    const second = await signedIn(app, 'NEW001');
    const blocked = await first.get('/api/my-quizzes');
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error, 'password_change_required');

    assert.equal((await change(first, 'not-it-123', 'Mango42tree')).status, 400);
    for (const weak of ['short1', 'onlyletters', '12345678', 'password123', 'xxNEW001xx9', 'River7stone', 'Start#4821quiz', `a1${'x'.repeat(80)}`]) {
      const res = await change(first, 'River7stone', weak);
      assert.equal(res.status, 400, weak);
      assert.equal(res.body.error, 'weak_password', weak);
    }

    const done = await change(first, 'River7stone', 'Mango42tree');
    assert.equal(done.status, 200);
    assert.equal(done.body.user.mustChangePassword, false);
    assert.equal((await first.get('/api/my-quizzes')).status, 200); // past every guard
    assert.equal((await second.get('/api/auth/me')).status, 401); // the other device is out
    await signedIn(app, 'NEW001', 'Mango42tree');
  });
});

describe('repeated sign-ins', () => {
  test('one account may succeed only so often in five minutes; others are not held up', async () => {
    await addUser(db, { regId: 'LOOP001' });
    const login = (regId, password = 'River7stone') => post(request(app), '/api/auth/login', { regId, password });
    // Refusals do not count towards it.
    assert.equal((await login('LOOP001', 'wrong1abc')).status, 401);
    for (let i = 0; i < 60; i += 1) assert.equal((await login(i % 2 ? 'loop001' : 'LOOP001')).status, 200, `try ${i + 1}`);
    const stopped = await login('LOOP001');
    assert.deepEqual([stopped.status, stopped.body.error], [429, 'rate_limited']);
    assert.equal((await login('STU002')).status, 200);
  });
});

describe('headers and errors', () => {
  test('security headers are present and health works', async () => {
    const res = await request(app).get('/api/health');
    assert.deepEqual(res.body, { ok: true });
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    assert.match(res.headers['permissions-policy'], /camera=\(self\)/);
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  test('database errors never reach the browser', async () => {
    const { app: broken, db: pool } = await setup('quiz_broken_test');
    await pool.query('SET FOREIGN_KEY_CHECKS = 0');
    await pool.query('DROP TABLE users');
    const original = console.error;
    console.error = () => {};
    const res = await post(request(broken), '/api/auth/login', { regId: 'STU001', password: 'River7stone' });
    console.error = original;
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, { error: 'server_error', message: 'Something went wrong' });
    await pool.end();
  });
});
