import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import request from 'supertest';
import { migrate } from '../src/db/migrate.js';
import { createFirstFaculty } from '../src/db/setup-faculty.js';
import { createQueue } from '../src/lib/queue.js';
import { normaliseBasePath } from '../src/config.js';
import { post, setup } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup('quiz_setup_test', { BASE_PATH: '/quiz/', NODE_ENV: 'production', TRUST_PROXY: '1' });
});
after(() => ctx.db.end());

test('the schema has every table and migrating twice is safe', async () => {
  await migrate(ctx.url);
  const [rows] = await ctx.db.query('SHOW TABLES');
  const tables = rows.map((row) => Object.values(row)[0]);
  const expected = [
    'users', 'user_profiles', 'departments', 'subjects', 'tests', 'questions', 'test_audience', 'test_attempt_grants',
    'test_attempts', 'proctor_events', 'proctor_captures', 'user_xp', 'activity_days', 'user_badges', 'settings', 'user_revocations',
  ];
  for (const table of expected) assert.ok(tables.includes(table), table);
});

test('the first faculty account can be created only once and must change its password', async () => {
  await assert.rejects(createFirstFaculty(ctx.db, { regId: 'x', name: 'A', password: 'River7stone' }), /ID/);
  await createFirstFaculty(ctx.db, { regId: 'emp001', name: 'Head', password: 'River7stone' });
  await assert.rejects(createFirstFaculty(ctx.db, { regId: 'EMP002', name: 'Two', password: 'River7stone' }), /already exists/);
  const [[user]] = await ctx.db.query("SELECT reg_id, must_change_password FROM users");
  assert.deepEqual({ ...user }, { reg_id: 'EMP001', must_change_password: 1 });
});

test('under a base path, production cookies are Secure and scoped, with HSTS', async () => {
  const res = await post(request(ctx.app), '/quiz/api/auth/login', { regId: 'EMP001', password: 'River7stone' });
  assert.equal(res.status, 200);
  assert.match(res.headers['set-cookie'][0], /Path=\/quiz/);
  assert.match(res.headers['set-cookie'][0], /Secure/);
  assert.match(res.headers['strict-transport-security'], /max-age=31536000/);
  assert.equal((await request(ctx.app).get('/api/health')).status, 404);
});

test('a full queue answers 503 with Retry-After instead of growing', async () => {
  const run = createQueue({ concurrency: 1, maxWaiting: 1 });
  let release;
  const first = run(() => new Promise((done) => (release = done)));
  const second = run(() => 'second');
  await assert.rejects(run(() => 'third'), (error) => error.status === 503 && error.retryAfter >= 2);
  await new Promise((done) => setImmediate(done));
  release('first');
  assert.deepEqual(await Promise.all([first, second]), ['first', 'second']);
});

test('base path is normalised and rejects odd characters', () => {
  assert.equal(normaliseBasePath('/'), '');
  assert.equal(normaliseBasePath('quiz/'), '/quiz');
  assert.throws(() => normaliseBasePath('/a b'));
});
