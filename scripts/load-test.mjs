// A mass quiz start against a real server process: every student signs in, opens the same quiz, starts it
// at once, answers, checks in and submits. The server is started by this script, on its own database.
//
//   TEST_DATABASE_URL=mysql://root:password@127.0.0.1:3306 node scripts/load-test.mjs
//
// Options (environment): STUDENTS (200), SECONDS in the exam (60), SPREAD seconds over which they arrive (2),
// FILES=1 to also download the pages and the face-check files, CPUS to pin the server to that many
// processor threads (a small server), DB_CONNECTIONS and HASH_WORKERS as for the server.
// Needs `npm run build` first. It creates and drops only the database quiz_load_test.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { cpus, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../server/src/lib/password.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const mysql = createRequire(join(root, 'server', 'package.json'))('mysql2/promise');
const BASE = process.env.TEST_DATABASE_URL || 'mysql://root@127.0.0.1:3399';
const NAME = 'quiz_load_test';
const STUDENTS = Number(process.env.STUDENTS || 200);
const SECONDS = Number(process.env.SECONDS || 60);
const SPREAD = Number(process.env.SPREAD || 2);
const FILES = process.env.FILES === '1';
const PORT = Number(process.env.LOAD_PORT || 3999);
const PASSWORD = 'River7stone';
const QUESTIONS = 30;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/* ---------- Data ---------- */
const admin = await mysql.createConnection(BASE);
await admin.query(`DROP DATABASE IF EXISTS ${NAME}`);
await admin.query(`CREATE DATABASE ${NAME} CHARACTER SET utf8mb4`);
await admin.end();
const url = new URL(BASE);
url.pathname = `/${NAME}`;
const folder = mkdtempSync(join(tmpdir(), 'quiz-load-'));
const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: String(PORT),
  DATABASE_URL: url.href,
  JWT_SECRET: 'load-test-only-secret-0123456789-abcdefgh',
  DEFAULT_PASSWORD: 'Start#4821quiz',
  PHOTO_DIR: join(folder, 'photos'),
  FILE_DIR: join(folder, 'files'),
  TRUST_PROXY: '0',
  CODEFORCES_EVERY_MIN: '0',
};

const run = (args) => new Promise((done, fail) => {
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
  child.on('exit', (code) => (code ? fail(new Error(`${args[0]} failed`)) : done()));
});
await run(['server/src/db/migrate.js']);

const db = await mysql.createConnection({ uri: url.href, timezone: 'Z' });
const hash = await hashPassword(PASSWORD);
const user = (regId, role) => [regId, role, `Load ${regId}`, role === 'student' ? 2 : null, hash, 0];
const rows = [user('FAC001', 'faculty'), ...Array.from({ length: STUDENTS }, (_, i) => user(`LT${String(i).padStart(4, '0')}`, 'student'))];
await db.query('INSERT INTO users (reg_id, role, name, year, password_hash, must_change_password) VALUES ?', [rows]);

/* ---------- The server, which reports its own memory and processor time ---------- */
const reporter = 'data:text/javascript,setInterval(()=>process.stderr.write(`LOAD ${process.memoryUsage().rss} ${process.cpuUsage().user+process.cpuUsage().system}\\n`),500).unref()';
const server = spawn(process.execPath, ['--import', reporter, 'server/src/server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
const usage = { peak: 0, cpu: 0, serverErrors: [] };
let leftOver = '';
server.stderr.on('data', (chunk) => {
  const lines = (leftOver + chunk).split('\n');
  leftOver = lines.pop();
  for (const line of lines) {
    const found = line.match(/^LOAD (\d+) (\d+)/);
    if (found) {
      usage.peak = Math.max(usage.peak, Number(found[1]));
      usage.cpu = Number(found[2]) / 1e6;
    } else if (line.trim()) usage.serverErrors.push(line);
  }
});
server.stdout.resume();
const pinned = Number(process.env.CPUS || 0);
if (pinned > 0) {
  if (process.platform === 'win32') execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${server.pid}).ProcessorAffinity = ${2 ** pinned - 1}`]);
  else execFileSync('taskset', ['-a', '-p', '-c', `0-${pinned - 1}`, String(server.pid)], { stdio: 'ignore' });
}

/* ---------- A browser, roughly ---------- */
const agent = new http.Agent({ keepAlive: true, maxSockets: STUDENTS * 2 });
const steps = new Map();
const busy = { retries: 0 };
const failures = [];

function send(method, path, { cookie, body, type = 'application/json', encoding } = {}) {
  const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  return new Promise((done, fail) => {
    const request = http.request({
      agent, host: '127.0.0.1', port: PORT, method, path,
      headers: {
        'X-Quiz-App': '1',
        ...(cookie ? { Cookie: cookie } : {}),
        ...(data ? { 'Content-Type': type, 'Content-Length': data.length } : {}),
        ...(encoding ? { 'Accept-Encoding': encoding } : {}),
      },
    }, (response) => {
      const parts = [];
      response.on('data', (part) => parts.push(part));
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
    });
    request.setTimeout(120_000, () => request.destroy(new Error('no answer in 2 minutes')));
    request.on('error', fail);
    request.end(data);
  });
}

/** One call as the app makes it: a 503 is retried after its Retry-After. The time includes the waiting. */
async function call(step, method, path, options = {}) {
  const retries = options.retries ?? 4;
  const began = performance.now();
  const record = steps.get(step) ?? { times: [], failed: 0, retried: 0 };
  steps.set(step, record);
  try {
    for (let attempt = 0; ; attempt += 1) {
      const res = await send(method, path, options);
      if (res.status === 503 && attempt < retries) {
        record.retried += 1;
        busy.retries += 1;
        await sleep(Math.min(30, Number(res.headers['retry-after']) || 3) * 1000);
        continue;
      }
      if (res.status >= 400) throw new Error(`${res.status} ${res.body.toString().slice(0, 120)}`);
      record.times.push(performance.now() - began);
      const json = String(res.headers['content-type'] ?? '').includes('json') && !res.headers['content-encoding'];
      return { ...res, data: json ? JSON.parse(res.body) : null };
    }
  } catch (error) {
    record.failed += 1;
    failures.push(`${step}: ${error.message}`);
    throw error;
  }
}

const jpeg = Buffer.alloc(40 * 1024, 7);
jpeg.set([0xff, 0xd8, 0xff, 0xe0], 0);
jpeg.set([0xff, 0xd9], jpeg.length - 2);

const assets = () => {
  const dist = join(root, 'client', 'dist');
  const page = readFileSync(join(dist, 'index.html'), 'utf8');
  const first = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const base = join(dist, 'proctor');
  const [version] = readdirSync(base);
  const checks = [
    ...readdirSync(join(base, version, 'models')).map((name) => `/proctor/${version}/models/${name}`),
    `/proctor/${version}/wasm/vision_wasm_internal.wasm`,
  ];
  return { first, checks };
};

async function student(i, quizId) {
  await sleep(Math.random() * SPREAD * 1000);
  if (FILES) {
    const files = assets();
    await call('open the app', 'GET', '/sign-in', { encoding: 'gzip' }).catch(() => {});
    await Promise.all(files.first.map((path) => call('app scripts and styles', 'GET', path, { encoding: 'gzip' })));
  }
  const login = await call('sign in', 'POST', '/api/auth/login', { body: { regId: `LT${String(i).padStart(4, '0')}`, password: PASSWORD }, retries: Number(process.env.LOGIN_RETRIES || 20) });
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  await call('quiz list', 'GET', '/api/my-quizzes', { cookie });
  await call('start screen', 'GET', `/api/my-quizzes/${quizId}`, { cookie });
  if (FILES) await Promise.all(assets().checks.map((path) => call('face-check files', 'GET', path, { encoding: 'gzip' })));
  const { data: made } = await call('begin', 'POST', `/api/my-quizzes/${quizId}/start`, { cookie, body: { consent: true, camera: true }, retries: 6 });
  const id = made.attemptId;
  const { data: exam } = await call('paper', 'GET', `/api/attempts/${id}`, { cookie });
  await call('photo', 'POST', `/api/attempts/${id}/capture?reason=start`, { cookie, body: jpeg, type: 'image/jpeg', retries: 0 }).catch(() => {});

  const answers = {};
  const visited = [];
  let rev = 0;
  const end = Date.now() + SECONDS * 1000;
  // A check-in every 5 seconds, and an answer saved about every 6.
  const checkIns = (async () => {
    await sleep(Math.random() * 5000);
    while (Date.now() < end) {
      await call('check-in', 'POST', `/api/attempts/${id}/ping`, { cookie, retries: 0 }).catch(() => {});
      await sleep(5000);
    }
  })();
  const answering = (async () => {
    let at = 0;
    while (Date.now() < end) {
      await sleep(3000 + Math.random() * 6000);
      const question = exam.questions[at++ % exam.questions.length];
      answers[question.id] = question.options[Math.floor(Math.random() * question.options.length)].i;
      visited.push(question.id);
      await call('save answer', 'PUT', `/api/attempts/${id}/state`, { cookie, body: { answers, flags: [], visited: [...new Set(visited)], at: 0, rev: ++rev } }).catch(() => {});
    }
  })();
  if (i % 10 === 0) await call('warning', 'POST', `/api/attempts/${id}/event`, { cookie, body: { type: 'no_face', seconds: 7 }, retries: 0 }).catch(() => {});
  await Promise.all([checkIns, answering]);
  await call('submit', 'POST', `/api/attempts/${id}/submit`, { cookie, body: { answers, flags: [], visited: [...new Set(visited)], at: 0, rev: ++rev }, retries: 8 });
}

/* ---------- Run ---------- */
let result = 1;
try {
  for (let i = 0; ; i += 1) {
    if (await send('GET', '/api/health').then((res) => res.status === 200, () => false)) break;
    if (i > 100) throw new Error(`the server did not start: ${usage.serverErrors.join(' | ')}`);
    await sleep(200);
  }
  const login = await send('POST', '/api/auth/login', { body: { regId: 'FAC001', password: PASSWORD } });
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  const staff = async (method, path, body) => {
    const res = await send(method, path, { cookie, body });
    if (res.status >= 300) throw new Error(`${path}: ${res.status} ${res.body}`);
    return res.body.length ? JSON.parse(res.body) : null;
  };
  const subject = await staff('POST', '/api/subjects', { name: 'Load' });
  const quiz = await staff('POST', '/api/quizzes', { subjectId: subject.id, title: 'Mass start', proctored: 'full', durationMin: 60 });
  for (let q = 1; q <= QUESTIONS; q += 1) {
    await staff('POST', `/api/quizzes/${quiz.id}/questions`, { kind: 'mcq', body: `Question ${q}: which is right?`, options: ['one', 'two', 'three', 'four'], answerIdx: q % 4 });
  }
  await staff('POST', `/api/quizzes/${quiz.id}/publish`);

  console.log(`${STUDENTS} students, arriving within ${SPREAD} s, ${SECONDS} s in the exam${FILES ? ', downloading the app and face-check files' : ''}${pinned ? `, server held to ${pinned} processor thread(s)` : ''}`);
  const cpuBefore = usage.cpu;
  const began = Date.now();
  // The faculty member watches the live counts while it happens.
  const watching = setInterval(() => call('faculty list', 'GET', '/api/quizzes', { cookie }).catch(() => {}), 10_000);
  const outcomes = await Promise.allSettled(Array.from({ length: STUDENTS }, (_, i) => student(i, quiz.id)));
  clearInterval(watching);
  const wall = (Date.now() - began) / 1000;
  await sleep(1000);

  const at = (list, share) => (list.length ? Math.round(list[Math.min(list.length - 1, Math.floor(list.length * share))]) : 0);
  console.log('\nstep                     calls   median ms   95% ms   slowest ms   waited(503)   failed');
  for (const [step, { times, failed, retried }] of steps) {
    times.sort((a, b) => a - b);
    console.log([step.padEnd(22), String(times.length).padStart(7), String(at(times, 0.5)).padStart(11), String(at(times, 0.95)).padStart(8),
      String(at(times, 1)).padStart(12), String(retried).padStart(13), String(failed).padStart(8)].join(' '));
  }
  const [[done]] = await db.query('SELECT COUNT(*) AS n, SUM(submitted_at IS NOT NULL) AS submitted, SUM(score IS NOT NULL) AS scored FROM test_attempts');
  const [[photos]] = await db.query('SELECT COUNT(*) AS n FROM proctor_captures');
  const [[xp]] = await db.query('SELECT COUNT(*) AS n FROM user_xp');
  const finished = outcomes.filter((o) => o.status === 'fulfilled').length;
  console.log(`\n${finished} of ${STUDENTS} students got all the way through in ${wall.toFixed(0)} s`);
  console.log(`database: ${done.n} attempts, ${Number(done.submitted)} submitted, ${Number(done.scored)} marked, ${photos.n} photos, ${xp.n} students with XP`);
  console.log(`server: ${Math.round(usage.peak / 1024 / 1024)} MB at most, ${(usage.cpu - cpuBefore).toFixed(1)} s of processor time`);
  console.log(`this computer: ${cpus().length} threads of ${cpus()[0].model.trim()}, ${Math.round(totalmem() / 2 ** 30)} GB (server, database and the pretend students all on it)`);
  if (failures.length) console.log(`\nfirst failures:\n${[...new Set(failures)].slice(0, 8).join('\n')}`);
  if (usage.serverErrors.length) console.log(`\nserver messages (${usage.serverErrors.length}):\n${usage.serverErrors.slice(0, 8).join('\n')}`);
  result = finished === STUDENTS && Number(done.submitted) === STUDENTS ? 0 : 1;
} finally {
  server.kill();
  agent.destroy();
  await db.query(`DROP DATABASE IF EXISTS ${NAME}`);
  await db.end();
  await sleep(500);
  rmSync(folder, { recursive: true, force: true });
}
process.exitCode = result;
