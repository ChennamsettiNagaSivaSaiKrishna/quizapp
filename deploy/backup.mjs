// One checked backup of everything that cannot be rebuilt: the database, proctoring photos, and uploaded
// files (team files and coding screenshots). Run it nightly.
//
//   node deploy/backup.mjs
//
// Settings (in .env): BACKUP_DIR (put it on another disk), BACKUP_KEEP_DAYS (14), MYSQLDUMP (the program).
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';
import mysql from 'mysql2/promise';
import { loadConfig } from '../server/src/config.js';
import { databaseOf, filesIn, program, sha256, stamp, withAccount } from './tools.mjs';

const config = loadConfig();
const database = databaseOf(config.databaseUrl);
const root = resolve(process.env.BACKUP_DIR || fileURLToPath(new URL('../data/backups', import.meta.url)));
const keepDays = Number(process.env.BACKUP_KEEP_DAYS || 14);
const dumper = process.env.MYSQLDUMP || 'mysqldump';

const name = `backup-${stamp()}`;
const partial = join(root, `${name}.partial`);

async function dump(file) {
  await withAccount(database, async (account) => {
    const { child, finished } = program(dumper, [account, '--single-transaction', '--no-tablespaces', '--default-character-set=utf8mb4', '--hex-blob', database.name]);
    await Promise.all([pipeline(child.stdout, createGzip(), createWriteStream(file, { mode: 0o600 })), finished]);
  });
}

/** Reads the dump back: it must unpack, end the way a finished dump does, and hold every table. */
async function checkDump(file, tables) {
  const found = new Set();
  let last = '';
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    const table = line.match(/^CREATE TABLE `([^`]+)`/);
    if (table) found.add(table[1]);
    if (line.trim()) last = line;
  }
  if (!last.startsWith('-- Dump completed')) throw new Error('the database dump is not complete');
  const missing = tables.filter((table) => !found.has(table));
  if (missing.length) throw new Error(`the database dump is missing: ${missing.join(', ')}`);
}

/** Copies a folder and compares each copy with its original. Files removed meanwhile are left out. */
async function copyChecked(from, to) {
  const files = [];
  for (const path of await filesIn(from)) {
    const target = join(to, path);
    await mkdir(dirname(target), { recursive: true });
    try {
      await copyFile(join(from, path), target);
      const hash = await sha256(target);
      if (hash !== (await sha256(join(from, path)))) throw new Error(`${path} was not copied correctly`);
      files.push({ path, bytes: (await stat(target)).size, sha256: hash });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return files;
}

async function prune() {
  const old = (await readdir(root)).filter((entry) => /^backup-\d{8}-\d{6}$/.test(entry)).sort();
  const limit = `backup-${stamp(new Date(Date.now() - keepDays * 86_400_000))}`;
  // The newest three always stay, whatever their age.
  for (const entry of old.slice(0, -3)) {
    if (entry < limit) await rm(join(root, entry), { recursive: true, force: true });
  }
}

try {
  await mkdir(partial, { recursive: true, mode: 0o700 });
  const db = await mysql.createConnection({ uri: config.databaseUrl });
  const [list] = await db.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'");
  const rows = {};
  for (const { t } of list) rows[t] = Number((await db.query('SELECT COUNT(*) AS n FROM ??', [t]))[0][0].n);
  await db.end();
  if (!list.length) throw new Error('the database has no tables');

  const sql = join(partial, 'database.sql.gz');
  await dump(sql);
  await checkDump(sql, list.map((row) => row.t));
  // The files are copied after the database, so every file the database names is there.
  const photos = await copyChecked(config.photoDir, join(partial, 'photos'));
  const files = await copyChecked(config.fileDir, join(partial, 'files'));

  const manifest = { made: new Date().toISOString(), database: { name: database.name, sha256: await sha256(sql), rows }, photos, files };
  await writeFile(join(partial, 'manifest.json'), JSON.stringify(manifest, null, 1), { mode: 0o600 });
  JSON.parse(await readFile(join(partial, 'manifest.json'), 'utf8'));
  await rename(partial, join(root, name));
  await prune();
  console.log(`Backup made and checked: ${join(root, name)}`);
  console.log(`  ${list.length} tables, ${photos.length} photos, ${files.length} uploaded files`);
} catch (error) {
  await rm(partial, { recursive: true, force: true });
  console.error(`BACKUP FAILED: ${error.message}`);
  process.exitCode = 1;
}
