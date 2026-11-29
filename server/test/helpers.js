import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { hashPassword } from '../src/lib/password.js';

const BASE_URL = process.env.TEST_DATABASE_URL || 'mysql://root@127.0.0.1:3399';
export const SECRET = 'test-only-secret-0123456789-abcdefghij';

/** A fresh, empty database for one test file. Only ever drops names ending in _test. */
export async function setup(name, env = {}, server = BASE_URL) {
  if (!name.endsWith('_test')) throw new Error('test database names must end in _test');
  const admin = await mysql.createConnection(server);
  await admin.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await admin.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4`);
  await admin.end();

  const url = new URL(server);
  url.pathname = `/${name}`;
  const photoDir = mkdtempSync(join(tmpdir(), 'quiz-photos-'));
  const fileDir = mkdtempSync(join(tmpdir(), 'quiz-files-'));
  process.once('exit', () => {
    for (const dir of [photoDir, fileDir]) rmSync(dir, { recursive: true, force: true });
  });
  const config = loadConfig({ NODE_ENV: 'test', PHOTO_DIR: photoDir, FILE_DIR: fileDir, DATABASE_URL: url.href, JWT_SECRET: SECRET, DEFAULT_PASSWORD: 'Start#4821quiz', ...env });
  await migrate(config.databaseUrl);
  const db = createPool(config);
  const app = createApp({ config, db });
  return { app, db, config, url: url.href };
}

export async function addUser(db, { regId, role = 'student', password = 'River7stone', mustChange = 0 }) {
  const [result] = await db.execute(
    'INSERT INTO users (reg_id, role, name, password_hash, must_change_password) VALUES (?, ?, ?, ?, ?)',
    [regId, role, `Test ${regId}`, await hashPassword(password), mustChange],
  );
  return result.insertId;
}

export const post = (agent, path, body) => agent.post(path).set('X-Quiz-App', '1').send(body);

export async function signedIn(app, regId, password = 'River7stone') {
  const agent = request.agent(app);
  const res = await post(agent, '/api/auth/login', { regId, password });
  if (res.status !== 200) throw new Error(`login failed for ${regId}: ${res.status} ${res.text}`);
  return agent;
}
