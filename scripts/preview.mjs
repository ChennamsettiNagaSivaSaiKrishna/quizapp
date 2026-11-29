// One-command local preview:  npm run preview
// Builds the client, starts a private MySQL in data/mysql (port 3399 or the next free one, this machine only),
// creates demo accounts and serves the app on http://localhost:3000.
// Local use only. It does not touch any MySQL you already have.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { classesDemo } from './preview-classes.mjs';
import { codingDemo } from './preview-coding.mjs';
import { proctoringDemo } from './preview-proctoring.mjs';
import { resultsDemo } from './preview-results.mjs';
import { rewardsDemo } from './preview-rewards.mjs';
import { teamsDemo } from './preview-teams.mjs';

if (process.env.NODE_ENV === 'production') {
  console.error('The preview must not run in production.');
  process.exit(1);
}
process.env.NODE_ENV = 'test'; // ignore any .env file: the preview has its own settings

// Demo accounts for the local preview database only. Never used anywhere else.
export const DEMO = [
  { regId: 'EMP014', role: 'faculty', name: 'Dr. Anil Rao', year: null, password: 'River7stone', mustChange: 0 },
  { regId: '22CS045', role: 'student', name: 'Riya Kulkarni', year: 2, password: 'River7stone', mustChange: 0 },
  // Shows the forced password change on first sign-in.
  { regId: '22CS046', role: 'student', name: 'Arjun Mehta', year: 2, password: 'Start#4821quiz', mustChange: 1 },
];

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
// Windows sometimes reserves a range of ports after a restart (3399 among them), so there are others to fall back on.
const open = (port) => new Promise((done) => {
  const probe = createServer().once('error', () => done(false)).listen(port, '127.0.0.1', () => probe.close(() => done(true)));
});
const answers = async (port) => {
  try {
    await (await mysql.createConnection(`mysql://root@127.0.0.1:${port}`)).end();
    return true;
  } catch {
    return false;
  }
};
async function databasePort() {
  if (process.env.PREVIEW_DB_PORT) return Number(process.env.PREVIEW_DB_PORT);
  const choices = [3399, 3499, 13399];
  // A database left running by an earlier preview first, then any port that can be opened.
  for (const port of choices) if (await answers(port)) return port;
  for (const port of choices) if (await open(port)) return port;
  throw new Error('No free port for the preview database. Set PREVIEW_DB_PORT.');
}
const DB_PORT = await databasePort();
const DB_URL = `mysql://root@127.0.0.1:${DB_PORT}`;
console.log(`preview database on port ${DB_PORT}`);
const MYSQLD = process.env.MYSQLD || 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqld.exe';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const reachable = async () => {
  try {
    await (await mysql.createConnection(DB_URL)).end();
    return true;
  } catch {
    return false;
  }
};

async function startDatabase() {
  if (await reachable()) return;
  if (!existsSync(MYSQLD)) throw new Error(`mysqld not found at ${MYSQLD}. Set MYSQLD to its path.`);
  const dataDir = join(root, 'data', 'mysql');
  mkdirSync(join(root, 'data'), { recursive: true });
  const common = ['--no-defaults', `--datadir=${dataDir}`];
  if (!existsSync(join(dataDir, 'mysql'))) {
    console.log('creating the preview database (first run only)...');
    execFileSync(MYSQLD, [...common, '--initialize-insecure'], { stdio: 'ignore' });
  }
  runDatabase([...common, `--port=${DB_PORT}`, '--bind-address=127.0.0.1', '--mysqlx=OFF', `--log-error=${join(root, 'data', 'mysqld.err')}`]);
  for (let i = 0; i < 60; i += 1) {
    if (await reachable()) return;
    await sleep(500);
  }
  throw new Error('The preview database did not start. See data/mysqld.err');
}

// A child of the preview, with no window of its own, and started again if it ever stops.
function runDatabase(args) {
  const startedAt = Date.now();
  spawn(MYSQLD, args, { stdio: 'ignore', windowsHide: true }).on('exit', (code) => {
    console.error(`preview database stopped (code ${code}). See data/mysqld.err`);
    // Give up if it cannot even stay up for a few seconds.
    if (Date.now() - startedAt > 5000) setTimeout(() => runDatabase(args), 1000);
  });
}

// A database left running by an earlier preview is reused; this brings it back if it goes away.
function watchDatabase() {
  let starting = false;
  setInterval(async () => {
    if (starting || (await reachable())) return;
    starting = true;
    console.error('preview database is not reachable, starting it again');
    await startDatabase().catch((error) => console.error(error.message));
    starting = false;
  }, 5000).unref();
}

console.log('building the screens...');
const { build } = await import('vite');
process.env.BASE_PATH = '/';
await build({ root: join(root, 'client'), configFile: join(root, 'client', 'vite.config.js'), mode: 'production', logLevel: 'warn' });

await startDatabase();
const admin = await mysql.createConnection(DB_URL);
await admin.query('CREATE DATABASE IF NOT EXISTS quiz_preview CHARACTER SET utf8mb4');
await admin.end();

const { createApp } = await import('../server/src/app.js');
const { loadConfig } = await import('../server/src/config.js');
const { migrate } = await import('../server/src/db/migrate.js');
const { createPool } = await import('../server/src/db/pool.js');
const { hashPassword } = await import('../server/src/lib/password.js');

const config = loadConfig({
  NODE_ENV: 'development',
  DATABASE_URL: `${DB_URL}/quiz_preview`,
  JWT_SECRET: 'local-preview-only-secret-0123456789-abcdef',
  DEFAULT_PASSWORD: 'Start#4821quiz',
  PORT: String(PORT),
  PHOTO_DIR: join(root, 'data', 'preview-photos'),
  FILE_DIR: join(root, 'data', 'preview-files'),
});
await migrate(config.databaseUrl, console.log);
const db = createPool(config);

// Demo accounts are reset on every start, so each preview begins the same way.
for (const user of DEMO) {
  await db.execute(
    `INSERT INTO users (reg_id, role, name, year, password_hash, must_change_password) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), must_change_password = VALUES(must_change_password), active = 1, deleted_at = NULL`,
    [user.regId, user.role, user.name, user.year, await hashPassword(user.password), user.mustChange],
  );
}

// Sample class, faculty and subjects, added once so your own changes in the preview are kept.
const sampleHash = await hashPassword('Start#4821quiz');
const NAMES = ['Aditi Sharma', 'Arjun Mehta', 'Deepika Nair', 'Farhan Ali', 'Gayathri Rao', 'Harish Kumar', 'Ishita Bose', 'Jayant Patil', 'Kavya Reddy', 'Lokesh Gowda',
  'Meena Iyer', 'Nikhil Jain', 'Pooja Hegde', 'Rahul Verma', 'Sana Khan', 'Tejas Shetty', 'Uma Pillai', 'Varun Das', 'Yamini Sen', 'Zoya Mirza',
  'Anand Prasad', 'Bhavana Murthy', 'Chirag Shah', 'Divya Menon', 'Eshan Roy', 'Fiona Dsouza'];
for (const [i, name] of NAMES.entries()) {
  const regId = `22CS${String(101 + i)}`;
  const [result] = await db.execute(
    "INSERT IGNORE INTO users (reg_id, role, name, year, password_hash, must_change_password, active) VALUES (?, 'student', ?, ?, ?, ?, ?)",
    [regId, name, i < 18 ? 2 : 3, sampleHash, i % 4 === 1 ? 1 : 0, i === 24 ? 0 : 1],
  );
  if (result.affectedRows && i % 5 !== 3) {
    await db.execute('INSERT IGNORE INTO user_profiles (user_id, email, phone) VALUES (?, ?, ?)',
      [result.insertId, `${name.split(' ')[0].toLowerCase()}@college.edu`, `98450${String(12200 + i * 7)}`]);
  }
}
for (const [regId, name] of [['EMP021', 'Prof. Meera Joshi'], ['EMP033', 'Dr. Imran Sheikh']]) {
  await db.execute("INSERT IGNORE INTO users (reg_id, role, name, password_hash, must_change_password) VALUES (?, 'faculty', ?, ?, 1)", [regId, name, sampleHash]);
}
for (const [name, code] of [['Data Structures', 'CS201'], ['Database Systems', 'CS204'], ['Operating Systems', 'CS301']]) {
  await db.execute('INSERT IGNORE INTO subjects (name, code) VALUES (?, ?)', [name, code]);
}

// Sample quizzes in every state, added only when there are none yet.
const [[{ quizCount }]] = await db.query('SELECT COUNT(*) AS quizCount FROM tests');
if (!quizCount) {
  const [[facultyRow]] = await db.query("SELECT id FROM users WHERE reg_id = 'EMP014'");
  const [subjects] = await db.query('SELECT id, name FROM subjects');
  const subject = (name) => subjects.find((s) => s.name === name)?.id ?? subjects[0].id;
  const hours = (n) => new Date(Date.now() + n * 3_600_000);
  const BANK = [
    ['mcq', 'Which structure gives constant average lookup time?', ['Array', 'Hash table', 'Linked list', 'Stack'], 1, null, 'A hash table finds the bucket from the key.'],
    ['tf', 'A max-heap keeps the largest key at the root', ['True', 'False'], 0, null, null],
    ['typed', 'What is the height of a tree with only a root?', null, null, ['0', 'zero'], 'Height counts edges.'],
    ['mcq', 'Which traversal of a binary search tree gives sorted keys?', ['Preorder', 'Inorder', 'Postorder', 'Level order'], 1, null, null],
    ['mcq', 'A binary heap is usually stored in', ['an array', 'a stack', 'a queue', 'a graph'], 0, null, null],
  ];
  const make = async ({ title, subjectName, status, minutes, attempts = 1, year = null, proctored = 'off', opens = null, closes = null, submitted = 0, questions = 5, deleted = false }) => {
    const [made] = await db.execute(
      `INSERT INTO tests (title, subject_id, status, duration_sec, max_attempts, target_year, proctored, opens_at, closes_at, question_types, created_by, deleted_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [title, subject(subjectName), status, minutes * 60, attempts, year, proctored, opens, closes, JSON.stringify(['mcq', 'tf', 'typed']), facultyRow.id, deleted ? new Date() : null, hours(-submitted - 1)],
    );
    for (const [i, [kind, body, options, answer, accepted, explanation]] of BANK.slice(0, questions).entries()) {
      await db.execute(
        'INSERT INTO questions (test_id, position, kind, body, options, answer_idx, accepted, explanation) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [made.insertId, i + 1, kind, body, options && JSON.stringify(options), answer, accepted && JSON.stringify(accepted), explanation],
      );
    }
    if (submitted) {
      const [students] = await db.query(`SELECT id FROM users WHERE role = 'student' AND active = 1 ${year ? `AND year = ${Number(year)}` : ''} ORDER BY id LIMIT ${Number(submitted)}`);
      for (const student of students) {
        await db.execute(
          "INSERT INTO test_attempts (test_id, user_id, attempt_no, paper, started_at, last_seen_at, submitted_at, score, total, counted) VALUES (?, ?, 1, '[]', ?, ?, ?, 3, ?, 1)",
          [made.insertId, student.id, hours(-2), hours(-1), hours(-1), questions],
        );
      }
    }
  };
  await make({ title: 'Unit 3 test: trees and heaps', subjectName: 'Data Structures', status: 'live', minutes: 30, year: 2, proctored: 'full', closes: hours(5), submitted: 11 });
  await make({ title: 'Quiz 4: joins and keys', subjectName: 'Database Systems', status: 'live', minutes: 15, attempts: 2, proctored: 'warnings', opens: hours(72), closes: hours(96), questions: 3 });
  await make({ title: 'Unit 2: process scheduling', subjectName: 'Operating Systems', status: 'draft', minutes: 45, questions: 2 });
  await make({ title: 'Unit 1: arrays and strings', subjectName: 'Data Structures', status: 'completed', minutes: 30, year: 2, proctored: 'full', closes: hours(-48), submitted: 17 });
  await make({ title: 'Warm-up quiz (old)', subjectName: 'Data Structures', status: 'draft', minutes: 10, questions: 1, deleted: true });
}

await studentDemo();
await resultsDemo(db);
await proctoringDemo(db, config.photoDir);
await rewardsDemo(db, config.timeZone);
await teamsDemo(db, config.timeZone, config.fileDir);
await classesDemo(db);
await codingDemo(db, config.timeZone, config.fileDir);

// Quizzes for the demo student (22CS045), so every student screen has something to show.
// Their attempts on the open ones are cleared on each start, so they can be taken again.
async function studentDemo() {
  const [[riya]] = await db.query("SELECT id FROM users WHERE reg_id = '22CS045'");
  const [[teacher]] = await db.query("SELECT id FROM users WHERE reg_id = 'EMP014'");
  const [[subject]] = await db.query("SELECT id FROM subjects WHERE name = 'Data Structures'");
  const hours = (n) => new Date(Date.now() + n * 3_600_000);
  const BANK = [
    ['mcq', 'Which structure serves items in the order they arrived?', ['Stack', 'Queue', 'Tree', 'Hash table'], 1, null, 'A queue is first in, first out.'],
    ['tf', 'The last item pushed on a stack is the first one popped.', ['True', 'False'], 0, null, null],
    ['typed', 'How many items are left after push 4, push 7 and one pop?', null, null, ['1', 'one'], 'Two pushes and one pop leave one item.'],
    ['mcq', 'Which operation looks at the top of a stack without removing it?', ['push', 'pop', 'peek', 'enqueue'], 2, null, null],
    ['mcq', 'Function calls are usually tracked with', ['a queue', 'a stack', 'a graph', 'a set'], 1, null, 'Each call is pushed, and popped when it returns.'],
    ['tf', 'A circular queue can reuse the space freed at its front.', ['True', 'False'], 0, null, null],
  ];

  const ensure = async (title, { status, minutes, minSubmit = 0, attempts = 1, proctored = 'off', report = 0, closes = null }) => {
    const [[found]] = await db.execute('SELECT id FROM tests WHERE title = ? AND deleted_at IS NULL LIMIT 1', [title]);
    if (found) {
      await db.execute('UPDATE tests SET status = ?, closes_at = ?, opens_at = NULL WHERE id = ?', [status, closes, found.id]);
      return { id: found.id, made: false };
    }
    const [made] = await db.execute(
      `INSERT INTO tests (title, subject_id, status, duration_sec, min_submit_sec, max_attempts, proctored, allow_report, shuffle_options, closes_at, question_types, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      [title, subject.id, status, minutes * 60, minSubmit, attempts, proctored, report, closes, JSON.stringify(['mcq', 'tf', 'typed']), teacher.id],
    );
    for (const [i, [kind, body, options, answer, accepted, explanation]] of BANK.entries()) {
      await db.execute(
        'INSERT INTO questions (test_id, position, kind, body, options, answer_idx, accepted, explanation) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [made.insertId, i + 1, kind, body, options && JSON.stringify(options), answer, accepted && JSON.stringify(accepted), explanation],
      );
    }
    return { id: made.insertId, made: true };
  };

  const proctored = await ensure('Quiz 5: queues under pressure', { status: 'live', minutes: 20, minSubmit: 60, proctored: 'warnings', closes: hours(5) });
  const practice = await ensure('Practice: stacks and queues', { status: 'live', minutes: 10, attempts: 3, report: 1 });
  const camera = await ensure('Try the camera: stacks', { status: 'live', minutes: 15, attempts: 3, proctored: 'full', closes: hours(48) });
  for (const quiz of [proctored, practice, camera]) await db.execute('DELETE FROM test_attempts WHERE test_id = ? AND user_id = ?', [quiz.id, riya.id]);
  await ensure('Recap: C pointers', { status: 'completed', minutes: 15, closes: hours(-30) });

  const done = await ensure('Warm-up: lists and stacks', { status: 'completed', minutes: 15, report: 1, closes: hours(-20) });
  if (done.made) {
    const [questions] = await db.execute('SELECT id, kind FROM questions WHERE test_id = ? ORDER BY position', [done.id]);
    const paper = questions.map((q) => ({ q: q.id, k: q.kind, o: q.kind === 'typed' ? null : q.kind === 'tf' ? [0, 1] : [0, 1, 2, 3] }));
    // Four right, one wrong, one left blank.
    const answers = Object.fromEntries([[0, 1], [1, 0], [2, 'one'], [3, 0], [4, 1]].map(([index, value]) => [questions[index].id, value]));
    await db.execute(
      `INSERT INTO test_attempts (test_id, user_id, attempt_no, paper, state, started_at, last_seen_at, submitted_at, reason, score, total, counted)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'submitted', 4, 6, 1)`,
      [done.id, riya.id, JSON.stringify(paper), JSON.stringify({ answers, flags: [], visited: [], at: 0, rev: 1, srv: {} }), hours(-22), hours(-21.8), hours(-21.8)],
    );
  }
}

// 127.0.0.1 only: nobody else on the network can reach the demo accounts.
createApp({ config, db }).listen(PORT, '127.0.0.1', () => {
  watchDatabase();
  console.log(`preview ready: http://localhost:${PORT}`);
  console.log(`demo IDs: ${DEMO.map((u) => `${u.regId} (${u.role})`).join(', ')}. Passwords are in scripts/preview.mjs`);
});
