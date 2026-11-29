// Puts a backup back. Stop the app first.
//
//   node deploy/restore.mjs <backup folder>          checks the backup and says what it would replace
//   node deploy/restore.mjs <backup folder> --yes    restores it
//
// The database in DATABASE_URL is emptied and filled from the backup. The present photo and file folders
// are renamed, not deleted. To try a restore without touching the real data, point DATABASE_URL,
// PHOTO_DIR and FILE_DIR somewhere else first. MYSQL names the database program.
import { createReadStream } from 'node:fs';
import { cp, mkdir, readFile, rename, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import mysql from 'mysql2/promise';
import { loadConfig } from '../server/src/config.js';
import { databaseOf, program, sha256, stamp, withAccount } from './tools.mjs';

const [from, flag] = process.argv.slice(2);
const config = loadConfig();
const database = databaseOf(config.databaseUrl);
const client = process.env.MYSQL || 'mysql';

async function main() {
  if (!from) throw new Error('Give the backup folder');
  const folder = resolve(from);
  const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
  const sql = join(folder, 'database.sql.gz');

  if ((await sha256(sql)) !== manifest.database.sha256) throw new Error('database.sql.gz has changed since the backup was made');
  for (const [part, list] of [['photos', manifest.photos], ['files', manifest.files]]) {
    for (const file of list) {
      if ((await sha256(join(folder, part, file.path))) !== file.sha256) throw new Error(`${part}/${file.path} has changed since the backup was made`);
    }
  }
  console.log(`Backup of ${manifest.made}: complete and unchanged.`);
  console.log(`  ${Object.keys(manifest.database.rows).length} tables, ${manifest.photos.length} photos, ${manifest.files.length} uploaded files`);

  const db = await mysql.createConnection({ uri: config.databaseUrl });
  try {
    const tablesNow = async () => (await db.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'"))[0].map((row) => row.t);
    const present = await tablesNow();
    if (flag !== '--yes') {
      console.log(`\nNothing was changed. Running again with --yes would replace the database "${database.name}" on ${database.host} (${present.length} tables now)`);
      console.log(`and the folders ${config.photoDir} and ${config.fileDir}.`);
      return;
    }

    await db.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of present) await db.query('DROP TABLE ??', [table]);
    await withAccount(database, async (account) => {
      const { child, finished } = program(client, [account, '--default-character-set=utf8mb4', database.name]);
      child.stdout.resume();
      await Promise.all([pipeline(createReadStream(sql), createGunzip(), child.stdin), finished]);
    });

    const restored = await tablesNow();
    const missing = Object.keys(manifest.database.rows).filter((table) => !restored.includes(table));
    if (missing.length) throw new Error(`tables missing after the restore: ${missing.join(', ')}`);
    for (const [table, then] of Object.entries(manifest.database.rows)) {
      const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM ??', [table]);
      // The app may have been writing while the backup ran, so a small difference is only reported.
      if (Number(n) !== then) console.log(`  note: ${table} has ${n} rows, ${then} were counted when the backup began`);
    }

    for (const [part, target, list] of [['photos', config.photoDir, manifest.photos], ['files', config.fileDir, manifest.files]]) {
      if (await stat(target).then(() => true, () => false)) await rename(target, `${target}.before-restore-${stamp()}`);
      await mkdir(dirname(target), { recursive: true });
      if (list.length) await cp(join(folder, part), target, { recursive: true });
      else await mkdir(target, { recursive: true });
    }
    console.log(`\nRestored into "${database.name}". Start the app again.`);
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(`RESTORE FAILED: ${error.message}`);
  process.exitCode = 1;
});
