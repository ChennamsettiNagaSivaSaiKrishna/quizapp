// Shared by backup.mjs and restore.mjs. Both work the same on Ubuntu and Windows.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

export function databaseOf(url) {
  const at = new URL(url);
  return {
    host: at.hostname,
    port: at.port || '3306',
    user: decodeURIComponent(at.username),
    password: decodeURIComponent(at.password),
    name: decodeURIComponent(at.pathname.slice(1)),
  };
}

/**
 * Runs a database program with the account in a short-lived private file,
 * so the password never shows in the list of running programs.
 */
export async function withAccount(database, work) {
  const folder = await mkdtemp(join(tmpdir(), 'quiz-db-'));
  const file = join(folder, 'account.cnf');
  const quote = (value) => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  await writeFile(file, `[client]\nhost=${quote(database.host)}\nport=${database.port}\nuser=${quote(database.user)}\npassword=${quote(database.password)}\nprotocol=tcp\n`, { mode: 0o600 });
  try {
    return await work(`--defaults-extra-file=${file}`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Starts a program and gives back it and a promise that fails with what it printed. */
export function program(command, args) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.on('data', (part) => {
    said = (said + part).slice(-2000);
  });
  const finished = new Promise((done, fail) => {
    child.on('error', (error) => fail(new Error(error.code === 'ENOENT' ? `${command} was not found. Set its full path (see deploy/README.md).` : error.message)));
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`${command} stopped with ${code}: ${said.trim()}`))));
  });
  return { child, finished };
}

export const sha256 = (file) => new Promise((done, fail) => {
  const hash = createHash('sha256');
  createReadStream(file).on('data', (part) => hash.update(part)).on('error', fail).on('end', () => done(hash.digest('hex')));
});

/** Every file under a folder, as paths relative to it. An absent folder has none. */
export async function filesIn(folder) {
  const found = await readdir(folder, { recursive: true, withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return found.filter((entry) => entry.isFile()).map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort();
}

export const stamp = (date = new Date()) => date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
