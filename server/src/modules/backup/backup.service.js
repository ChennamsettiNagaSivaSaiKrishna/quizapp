// Everything in the app as one file, and putting such a file back. Faculty only.
//
// Files can also be put back on their own, for a server whose disk is emptied at every update: only the
// files the app still points to and no longer has are added. No row changes and no file is overwritten.
//
// Putting a backup back happens in three steps, so that nothing is lost:
//  1. check: the upload is unpacked into a temporary folder and every part is checked against the manifest;
//     the database is not touched.
//  2. the browser saves a backup of what is in the app now.
//  3. restore: every row is replaced inside one transaction and compared with the file before it is
//     committed; any difference, broken link between rows or error rolls all of it back. Only then are the
//     file folders swapped, the old ones kept beside them.
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ZipArchive } from 'archiver';
import mysql from 'mysql2/promise';
import { migrationList } from '../../db/migrate.js';
import { HttpError } from '../../lib/httpError.js';
import * as v from '../../lib/validate.js';
import { APP, canonicalRow, dataStatements, FILE_ENTRY, FORMAT, readTable, safePath, sha256, TABLE_ENTRY, tableText } from './format.js';
import { openZip } from './zip.js';

const MAX_UPLOAD = 2 * 1024 ** 3;
const MAX_UNPACKED = 4 * 1024 ** 3;
const MAX_ENTRIES = 60_000;
const PENDING_MS = 30 * 60_000;
const BATCH_BYTES = 1_000_000;
const BATCH_ROWS = 500;
const LAST = 'last_backup_at';
const AREAS = ['photos', 'files'];

/** Where rows point to files. A row whose file was deleted on purpose is removed or has its name emptied. */
const REFERENCES = [
  { area: 'files', folder: 'coding/', sql: 'SELECT stored_name AS name FROM coding_shots WHERE stored_name IS NOT NULL' },
  { area: 'files', folder: 'lab/', sql: 'SELECT stored_name AS name FROM lab_shots' },
  { area: 'files', folder: '', sql: 'SELECT stored_name AS name FROM team_resources WHERE stored_name IS NOT NULL' },
  { area: 'photos', folder: '', sql: 'SELECT file_name AS name FROM proctor_captures' },
];

/** What the screens count, worked out the same way from the file and from the database. */
const COUNTS = [
  { key: 'students', label: 'Students', table: 'users', where: "role = 'student' AND deleted_at IS NULL", test: (r) => r.role === 'student' && r.deleted_at === null },
  { key: 'faculty', label: 'Faculty', table: 'users', where: "role = 'faculty' AND deleted_at IS NULL", test: (r) => r.role === 'faculty' && r.deleted_at === null },
  { key: 'sections', label: 'Sections', table: 'sections' },
  { key: 'teams', label: 'Teams', table: 'teams' },
  { key: 'tasks', label: 'Team tasks', table: 'team_tasks' },
  { key: 'quizzes', label: 'Quizzes', table: 'tests', where: 'deleted_at IS NULL', test: (r) => r.deleted_at === null },
  { key: 'attempts', label: 'Finished quiz attempts', table: 'test_attempts', where: 'submitted_at IS NOT NULL', test: (r) => r.submitted_at !== null },
  { key: 'problems', label: 'Coding problems', table: 'coding_problems' },
  { key: 'solves', label: 'Coding problems solved', table: 'coding_solves', where: "status = 'solved'", test: (r) => r.status === 'solved' },
  { key: 'labs', label: 'Labs', table: 'labs' },
  { key: 'labWorks', label: 'Lab uploads', table: 'lab_works' },
];

const bad = (message) => new HttpError(400, 'bad_backup', message);
const conflict = (message) => new HttpError(409, 'conflict', message);
const q = (name) => `\`${name.replace(/`/g, '')}\``;

/** Every file under a folder, as paths with forward slashes. A missing folder has none. */
async function filesUnder(root, base = '') {
  const found = [];
  let items;
  try {
    items = await readdir(join(root, base), { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return found;
    throw error;
  }
  for (const item of items) {
    const path = base ? `${base}/${item.name}` : item.name;
    if (item.isDirectory()) found.push(...(await filesUnder(root, path)));
    else if (item.isFile()) found.push(path);
  }
  return found.sort();
}

export function backupService({ config, db, sessions }) {
  const folderOf = (area) => (area === 'photos' ? config.photoDir : config.fileDir);
  let busy = false;
  let pending = null; // { id, dir, manifest, userId, at }

  /** A connection of its own: dates and JSON arrive exactly as stored, and times are UTC as in the app. */
  async function connect() {
    const connection = await mysql.createConnection({
      uri: config.databaseUrl,
      timezone: 'Z',
      charset: 'utf8mb4',
      dateStrings: true,
      supportBigNumbers: true,
      bigNumberStrings: true,
      typeCast: (field, next) => (field.type === 'JSON' ? field.string('utf8') : next()),
    });
    await connection.query("SET time_zone = '+00:00'");
    return connection;
  }

  /** The app's tables with the columns that can be written, which hold JSON, and the key that orders them. */
  async function schemaOf(connection) {
    const [[{ version }]] = await connection.query('SELECT VERSION() AS version');
    const dialect = /mariadb/i.test(version) ? 'mariadb' : 'mysql';
    const [tables] = await connection.query("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'");
    const [columns] = await connection.query(
      'SELECT TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS type, EXTRA AS extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION',
    );
    const [keys] = await connection.query(
      "SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY TABLE_NAME, ORDINAL_POSITION",
    );
    // MariaDB keeps JSON as text with a json_valid() check instead of a JSON type.
    const json = new Set(columns.filter((row) => row.type === 'json').map((row) => `${row.t}.${row.c}`));
    if (dialect === 'mariadb') {
      const [checks] = await connection.query('SELECT TABLE_NAME AS t, CHECK_CLAUSE AS clause FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE()');
      for (const row of checks) {
        const found = /json_valid\(`?(\w+)`?\)/i.exec(row.clause);
        if (found) json.add(`${row.t}.${found[1]}`);
      }
    }
    const map = new Map();
    for (const { t } of tables) {
      if (t === 'schema_migrations') continue;
      // Only computed columns are left out. MySQL also writes “DEFAULT_GENERATED” on every column with a default time.
      const own = columns.filter((row) => row.t === t && !/(virtual|stored) generated/i.test(row.extra)).map((row) => row.c);
      const key = keys.filter((row) => row.t === t).map((row) => row.c);
      map.set(t, { columns: own, json: new Set(own.filter((c) => json.has(`${t}.${c}`))), key: key.length ? key : own });
    }
    return { dialect, tables: map };
  }

  async function countsNow(connection) {
    const out = {};
    for (const item of COUNTS) {
      const [[row]] = await connection.query(`SELECT COUNT(*) AS n FROM ${q(item.table)}${item.where ? ` WHERE ${item.where}` : ''}`);
      out[item.key] = Number(row.n);
    }
    return out;
  }

  async function filesNow() {
    let count = 0;
    let bytes = 0;
    for (const area of AREAS) {
      for (const path of await filesUnder(folderOf(area))) {
        count += 1;
        bytes += (await stat(join(folderOf(area), path))).size;
      }
    }
    return { count, bytes };
  }

  async function photoBytes() {
    let bytes = 0;
    for (const path of await filesUnder(config.photoDir)) bytes += (await stat(join(config.photoDir, path))).size;
    return bytes;
  }

  /** The files the app points to and the files on the server, each as "area/path". */
  async function fileState(connection) {
    const wanted = new Set();
    for (const { area, folder, sql } of REFERENCES) {
      const [rows] = await connection.query(sql);
      for (const row of rows) wanted.add(`${area}/${folder}${row.name}`);
    }
    const here = new Set();
    for (const area of AREAS) {
      for (const path of await filesUnder(folderOf(area))) here.add(`${area}/${path}`);
    }
    return { wanted, here, missing: [...wanted].filter((key) => !here.has(key)).length };
  }

  /* ---------- Download ---------- */

  /** Writes the whole app as a zip into `output`. Rows come from one consistent moment. */
  async function writeBackup(output, { photos }) {
    const connection = await connect();
    const zip = new ZipArchive({ zlib: { level: 6 } });
    const failed = new Promise((resolve, reject) => {
      zip.on('error', reject);
      // The browser went away: stop instead of waiting for it.
      output.on('close', () => {
        if (!output.writableFinished) reject(new Error('the download was stopped'));
      });
    });
    failed.catch(() => {});
    zip.pipe(output);
    // One entry at a time, so a large backup is never held in memory whole.
    const add = async (data, name, store = false) => {
      const written = once(zip, 'entry');
      zip.append(data, { name, store });
      await Promise.race([written, failed]);
    };
    const manifest = { app: APP, format: FORMAT, createdAt: new Date().toISOString(), photos, tables: [], files: [] };
    try {
      await connection.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
      const schema = await schemaOf(connection);
      manifest.dialect = schema.dialect;
      manifest.migrations = (await connection.query('SELECT name FROM schema_migrations ORDER BY name'))[0].map((row) => row.name);
      for (const [name, table] of [...schema.tables].sort(([a], [b]) => a.localeCompare(b))) {
        const [rows] = await connection.query({ sql: `SELECT ${table.columns.map(q).join(', ')} FROM ${q(name)} ORDER BY ${table.key.map(q).join(', ')}`, rowsAsArray: true });
        const data = Buffer.from(tableText(table.columns, rows), 'utf8');
        manifest.tables.push({ name, columns: table.columns, rows: rows.length, bytes: data.length, sha256: sha256(data) });
        await add(data, `tables/${name}.jsonl`);
      }
      manifest.counts = await countsNow(connection);
      await connection.query('COMMIT');
      for (const area of photos ? AREAS : ['files']) {
        for (const path of await filesUnder(folderOf(area))) {
          if (!safePath(path)) continue; // only names the app itself makes
          let data;
          try {
            data = await readFile(join(folderOf(area), path));
          } catch (error) {
            if (error.code === 'ENOENT') continue; // removed a moment ago
            throw error;
          }
          manifest.files.push({ area, path, bytes: data.length, sha256: sha256(data) });
          await add(data, `files/${area}/${path}`, true);
        }
      }
      await add(Buffer.from(JSON.stringify(manifest, null, 1)), 'manifest.json');
      await zip.finalize();
    } catch (error) {
      zip.abort();
      throw error;
    } finally {
      await connection.end().catch(() => {});
    }
    return manifest;
  }

  /* ---------- Check ---------- */

  async function dropPending() {
    if (pending) await rm(pending.dir, { recursive: true, force: true });
    pending = null;
  }

  /** Saves the request body to a file, refusing anything over the limit. */
  async function receive(req, path) {
    if (Number(req.headers['content-length']) > MAX_UPLOAD) throw new HttpError(413, 'too_large', 'The file is too large');
    let total = 0;
    const limit = new Transform({
      transform(chunk, _encoding, done) {
        total += chunk.length;
        if (total > MAX_UPLOAD) done(new HttpError(413, 'too_large', 'The file is too large'));
        else done(null, chunk);
      },
    });
    await pipeline(req, limit, createWriteStream(path, { mode: 0o600 }));
    if (!total) throw bad('Choose a backup file');
  }

  /** Unpacks the zip into `into`, refusing anything that is not part of a backup. */
  async function unpack(zipPath, into) {
    let zip;
    try {
      zip = await openZip(zipPath, { maxEntries: MAX_ENTRIES, maxBytes: MAX_UNPACKED });
    } catch (error) {
      throw error.zip ? bad(`This is not a usable backup: ${error.message}`) : error;
    }
    const seen = new Set();
    try {
      for (const entry of zip.entries) {
        if (entry.name.endsWith('/')) continue;
        const file = FILE_ENTRY.exec(entry.name);
        if (entry.name !== 'manifest.json' && !TABLE_ENTRY.test(entry.name) && !(file && safePath(file[2]))) {
          throw bad(`This is not a backup from this app: it holds “${entry.name.slice(0, 80)}”`);
        }
        if (seen.has(entry.name)) throw bad('The backup holds the same part twice');
        seen.add(entry.name);
        const target = join(into, ...entry.name.split('/'));
        await mkdir(join(target, '..'), { recursive: true });
        await writeFile(target, await zip.read(entry), { flag: 'wx' });
      }
    } catch (error) {
      throw error.zip ? bad(`This is not a usable backup: ${error.message}`) : error;
    } finally {
      await zip.close();
    }
  }

  /**
   * Checks every part of an unpacked backup against its manifest and this app. Returns the manifest,
   * what the file holds and what restoring it involves. Nothing in the app is touched.
   */
  async function inspect(dir, user) {
    let manifest;
    try {
      manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    } catch {
      throw bad('This is not a backup from this app: it has no list of its contents');
    }
    if (manifest?.app !== APP) throw bad('This is not a backup from this app');
    if (manifest.format !== FORMAT) throw bad('This backup was made by a newer version of the app. Update the app first.');
    if (!Array.isArray(manifest.tables) || !Array.isArray(manifest.files) || !Array.isArray(manifest.migrations)) throw bad('The backup’s list of contents is damaged');

    const known = (await migrationList()).map((item) => item.name);
    if (manifest.migrations.some((name) => !known.includes(name))) throw bad('This backup was made by a newer version of the app. Update the app first.');
    const later = known.filter((name) => !manifest.migrations.includes(name));

    const connection = await connect();
    let schema;
    let now;
    let state;
    try {
      schema = await schemaOf(connection);
      now = await countsNow(connection);
      state = await fileState(connection);
    } finally {
      await connection.end().catch(() => {});
    }

    const listed = new Set();
    const tallies = {};
    let faculty = 0;
    let you = false;
    for (const table of manifest.tables) {
      const name = String(table?.name);
      if (!/^[a-z0-9_]+$/.test(name) || listed.has(name)) throw bad('The backup’s list of contents is damaged');
      listed.add(name);
      const here = schema.tables.get(name);
      if (!here) throw bad(`This backup holds a table this app does not have (${name}). It may come from a newer version.`);
      let data;
      try {
        data = await readFile(join(dir, 'tables', `${name}.jsonl`));
      } catch {
        throw bad(`Part of the backup is missing: the ${name} table`);
      }
      if (data.length !== table.bytes || sha256(data) !== table.sha256) throw bad(`Part of the backup is damaged: the ${name} table`);
      let parsed;
      try {
        parsed = readTable(data.toString('utf8'));
      } catch (error) {
        throw bad(`Part of the backup is damaged: the ${name} table (${error.message})`);
      }
      if (JSON.stringify(parsed.columns) !== JSON.stringify(table.columns) || parsed.rows.length !== table.rows) throw bad(`Part of the backup is damaged: the ${name} table`);
      const missing = parsed.columns.filter((column) => !here.columns.includes(column));
      if (missing.length) throw bad(`This backup holds ${name}.${missing[0]}, which this app does not have. It may come from a newer version.`);
      if (!later.length && parsed.columns.length !== here.columns.length) throw bad(`Part of the backup is damaged: the ${name} table has columns missing`);

      const objects = parsed.rows.map((row) => Object.fromEntries(parsed.columns.map((column, i) => [column, row[i]])));
      for (const item of COUNTS.filter((count) => count.table === name)) tallies[item.key] = item.test ? objects.filter(item.test).length : objects.length;
      if (name === 'users') {
        const usable = objects.filter((row) => row.role === 'faculty' && Number(row.active) === 1 && row.deleted_at === null);
        faculty = usable.length;
        you = usable.some((row) => row.reg_id === (user.reg_id ?? user.regId));
      }
    }
    if (!later.length) {
      const absent = [...schema.tables.keys()].filter((name) => !listed.has(name));
      if (absent.length) throw bad(`Part of the backup is missing: the ${absent[0]} table`);
    }
    if (!listed.has('users') || !faculty) throw bad('This backup has no faculty account that can sign in, so nobody could use the app after restoring it');

    const files = new Set();
    for (const file of manifest.files) {
      const key = `${file?.area}/${file?.path}`;
      if (!AREAS.includes(file?.area) || typeof file.path !== 'string' || !safePath(file.path) || files.has(key)) throw bad('The backup’s list of files is damaged');
      if (file.area === 'photos' && !manifest.photos) throw bad('The backup’s list of files is damaged');
      files.add(key);
      let data;
      try {
        data = await readFile(join(dir, 'files', file.area, ...file.path.split('/')));
      } catch {
        throw bad(`A file is missing from the backup: ${file.path}`);
      }
      if (data.length !== file.bytes || sha256(data) !== file.sha256) throw bad(`A file in the backup is damaged: ${file.path}`);
    }
    for (const area of AREAS) {
      for (const path of await filesUnder(join(dir, 'files', area))) {
        if (!files.has(`${area}/${path}`)) throw bad(`The backup holds a file not in its list: ${path}`);
      }
    }

    const fileNow = await filesNow();
    const putBack = { inFile: files.size, here: 0, add: 0, unused: 0, missing: state.missing };
    for (const key of files) putBack[state.here.has(key) ? 'here' : state.wanted.has(key) ? 'add' : 'unused'] += 1;
    return {
      manifest,
      later,
      summary: {
        madeAt: manifest.createdAt,
        photos: Boolean(manifest.photos),
        older: later.length > 0,
        youCanSignIn: you,
        counts: COUNTS.map(({ key, label }) => ({ key, label, file: tallies[key] ?? 0, now: now[key] })),
        files: { file: manifest.files.length, now: fileNow.count },
        putBack,
      },
    };
  }

  /* ---------- Restore ---------- */

  /** Copies a backup's files beside the live folder and checks every copy. */
  async function stageFiles(dir, manifest, area) {
    const incoming = `${folderOf(area)}.incoming`;
    await rm(incoming, { recursive: true, force: true });
    await mkdir(join(incoming, '..'), { recursive: true });
    // cp makes `incoming` a copy of the folder itself.
    if (manifest.files.some((file) => file.area === area)) await cp(join(dir, 'files', area), incoming, { recursive: true, errorOnExist: true, force: false });
    else await mkdir(incoming);
    for (const file of manifest.files.filter((item) => item.area === area)) {
      const data = await readFile(join(incoming, ...file.path.split('/')));
      if (data.length !== file.bytes || sha256(data) !== file.sha256) throw new Error(`${file.path} was not copied correctly`);
    }
    return incoming;
  }

  async function insertRows(connection, name, columns, rows) {
    const head = `INSERT INTO ${q(name)} (${columns.map(q).join(', ')}) VALUES `;
    const one = `(${columns.map(() => '?').join(', ')})`;
    let batch = [];
    let size = 0;
    const flush = async () => {
      if (!batch.length) return;
      await connection.query(head + batch.map(() => one).join(', '), batch.flat());
      batch = [];
      size = 0;
    };
    for (const row of rows) {
      batch.push(row);
      size += row.reduce((sum, value) => sum + (value === null ? 4 : Buffer.isBuffer(value) ? value.length * 2 : String(value).length), 0);
      if (batch.length >= BATCH_ROWS || size >= BATCH_BYTES) await flush();
    }
    await flush();
  }

  /** Replaces every row inside one transaction, and commits only when the result matches the file exactly. */
  async function replaceRows(dir, manifest, later) {
    const connection = await connect();
    try {
      const schema = await schemaOf(connection);
      const tables = await Promise.all(manifest.tables.map(async (table) => ({ table, ...readTable(await readFile(join(dir, 'tables', `${table.name}.jsonl`), 'utf8')) })));
      await connection.query('SET FOREIGN_KEY_CHECKS = 0');
      await connection.query('START TRANSACTION');
      try {
        // Sign-in versions as they are now, so that none is ever handed out twice.
        const [versions] = await connection.query('SELECT user_id AS id, token_version AS version FROM user_revocations FOR UPDATE');
        for (const name of schema.tables.keys()) await connection.query(`DELETE FROM ${q(name)}`);
        for (const { table, columns, rows } of tables) await insertRows(connection, table.name, columns, rows);

        // Read back and compare every row before anything is committed.
        for (const { table, columns, rows } of tables) {
          const here = schema.tables.get(table.name);
          const isJson = columns.map((column) => here.json.has(column));
          const [stored] = await connection.query({ sql: `SELECT ${columns.map(q).join(', ')} FROM ${q(table.name)}`, rowsAsArray: true });
          const want = rows.map((row) => canonicalRow(row, isJson)).sort();
          const got = stored.map((row) => canonicalRow(row, isJson)).sort();
          if (want.length !== got.length || want.some((line, i) => line !== got[i])) throw new Error(`the ${table.name} table did not come back exactly`);
        }

        // A backup from an older version gets the data changes made since.
        const migrations = await migrationList();
        for (const item of migrations.filter((m) => later.includes(m.name))) {
          for (const statement of dataStatements(await readFile(item.url, 'utf8'))) await connection.query(statement);
        }

        // Every link between rows must lead somewhere.
        const [links] = await connection.query(
          `SELECT CONSTRAINT_NAME AS name, TABLE_NAME AS t, COLUMN_NAME AS c, REFERENCED_TABLE_NAME AS rt, REFERENCED_COLUMN_NAME AS rc
             FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`,
        );
        const groups = Map.groupBy(links, (link) => `${link.t}.${link.name}`);
        for (const parts of groups.values()) {
          const { t, rt } = parts[0];
          const set = parts.map((p) => `c.${q(p.c)} IS NOT NULL`).join(' AND ');
          const join_ = parts.map((p) => `r.${q(p.rc)} = c.${q(p.c)}`).join(' AND ');
          const [[{ n }]] = await connection.query(`SELECT COUNT(*) AS n FROM ${q(t)} c WHERE ${set} AND NOT EXISTS (SELECT 1 FROM ${q(rt)} r WHERE ${join_})`);
          if (Number(n)) throw new Error(`${n} row(s) in ${t} point to something that is not in the backup`);
        }

        // Everyone signs in again.
        await connection.query(
          `INSERT INTO user_revocations (user_id, token_version, revoked_at) SELECT id, 1, UTC_TIMESTAMP() FROM users
           ON DUPLICATE KEY UPDATE token_version = token_version + 1, revoked_at = UTC_TIMESTAMP()`,
        );
        for (const { id, version } of versions) {
          await connection.query('UPDATE user_revocations SET token_version = GREATEST(token_version, ?) WHERE user_id = ?', [Number(version) + 1, id]);
        }
        await connection.query('COMMIT');
      } catch (error) {
        await connection.query('ROLLBACK').catch(() => {});
        throw error;
      }
    } finally {
      await connection.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
      await connection.end().catch(() => {});
    }
  }

  /** The checked upload this person is about to use, if it is still there and fresh. */
  async function checkedUpload(user, id) {
    if (busy) throw conflict('A backup is being checked or restored. Try again in a minute.');
    if (!pending || pending.id !== id || pending.userId !== user.id) throw conflict('Choose the backup file again');
    if (Date.now() - pending.at > PENDING_MS) {
      await dropPending();
      throw conflict('That check is more than 30 minutes old. Choose the backup file again.');
    }
    return pending;
  }

  return {
    /** What the Download tab shows. */
    async summary() {
      const connection = await connect();
      try {
        const counts = await countsNow(connection);
        const [[last]] = await connection.query('SELECT value FROM settings WHERE name = ?', [LAST]);
        const files = await filesNow();
        const { missing } = await fileState(connection);
        return {
          missing,
          counts: COUNTS.map(({ key, label }) => ({ key, label, now: counts[key] })),
          files: files.count,
          fileBytes: files.bytes,
          photoBytes: await photoBytes(),
          lastAt: last ? JSON.parse(last.value) : null,
        };
      } finally {
        await connection.end().catch(() => {});
      }
    },

    async download(user, query, res) {
      const photos = query?.photos === '1';
      const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .format(new Date()).replace(/[^0-9]+/g, '-');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="quiz-backup-${stamp}.zip"`);
      res.setHeader('Cache-Control', 'no-store');
      await writeBackup(res, { photos });
      await db.execute(
        'INSERT INTO settings (name, value, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)',
        [LAST, JSON.stringify(new Date().toISOString()), user.id],
      ).catch(() => {});
    },

    /** Step 1: unpacks and checks an uploaded backup. The app is not changed. */
    async check(user, req) {
      if (busy) throw conflict('A backup is being checked or restored. Try again in a minute.');
      busy = true;
      const dir = join(tmpdir(), 'quiz-restore', `${Date.now()}-${user.id}`);
      try {
        await dropPending();
        await mkdir(dir, { recursive: true });
        const zipPath = join(dir, 'upload.zip');
        await receive(req, zipPath);
        const unpacked = join(dir, 'unpacked');
        await unpack(zipPath, unpacked);
        await rm(zipPath, { force: true });
        const { manifest, later, summary } = await inspect(unpacked, user);
        const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
        pending = { id, dir, unpacked, manifest, later, userId: user.id, at: Date.now() };
        return { id, ...summary };
      } catch (error) {
        await rm(dir, { recursive: true, force: true });
        throw error;
      } finally {
        busy = false;
      }
    },

    async cancel(user) {
      if (pending && pending.userId === user.id && !busy) await dropPending();
    },

    /** Step 3, files only: adds the checked backup's files that the app points to and no longer has. */
    async putBack(user, body) {
      const { dir, unpacked, manifest } = await checkedUpload(user, body?.id);
      busy = true;
      try {
        const connection = await connect();
        try {
          const { wanted } = await fileState(connection);
          let added = 0;
          const problems = [];
          for (const file of manifest.files) {
            if (!wanted.has(`${file.area}/${file.path}`)) continue;
            const target = join(folderOf(file.area), ...file.path.split('/'));
            try {
              const data = await readFile(join(unpacked, 'files', file.area, ...file.path.split('/')));
              if (data.length !== file.bytes || sha256(data) !== file.sha256) throw new Error('it is damaged');
              await mkdir(dirname(target), { recursive: true });
              // "wx" never replaces a file that is there.
              await writeFile(target, data, { flag: 'wx' });
              added += 1;
            } catch (error) {
              if (error.code === 'EEXIST') continue;
              // A half-written file would count as there and never be put back again.
              await rm(target, { force: true }).catch(() => {});
              problems.push(`${file.path}: ${error.message}`);
              if (error.code === 'ENOSPC') break;
            }
          }
          return { added, stillMissing: (await fileState(connection)).missing, problems: problems.slice(0, 5) };
        } finally {
          await connection.end().catch(() => {});
        }
      } finally {
        busy = false;
        pending = null;
        await rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    },

    /** Step 3: replaces everything with the checked backup. */
    async restore(user, body) {
      if (body?.confirm !== 'RESTORE') throw v.bad('Type RESTORE to confirm');
      const { dir, unpacked, later } = await checkedUpload(user, body?.id);
      busy = true;
      const staged = [];
      try {
        // Checked again, in case anything changed on disk since.
        const { manifest, summary } = await inspect(unpacked, user);
        // Photos are replaced only when the backup has them; otherwise those on the server stay.
        const areas = manifest.photos ? AREAS : ['files'];
        try {
          for (const area of areas) staged.push([area, await stageFiles(unpacked, manifest, area)]);
        } catch (error) {
          throw new HttpError(500, 'restore_failed', `Nothing was changed: the files could not be prepared (${error.message})`);
        }
        try {
          await replaceRows(unpacked, manifest, later);
        } catch (error) {
          throw new HttpError(500, 'restore_failed', `Nothing was changed: ${error.message}`);
        }
        sessions.forgetAll();

        // The rows are in; now the folders. The old ones are kept beside them until the next restore.
        const problems = [];
        for (const [area, incoming] of staged) {
          const live = folderOf(area);
          const old = `${live}.before-restore`;
          try {
            await rm(old, { recursive: true, force: true });
            await rename(live, old).catch((error) => {
              if (error.code !== 'ENOENT') throw error;
            });
            await rename(incoming, live);
          } catch (error) {
            problems.push(`${area}: ${error.message}. The restored files are in ${incoming}`);
          }
        }
        staged.length = 0;

        // Proof: everything counted again, and every file compared with the backup.
        const connection = await connect();
        let now;
        try {
          now = await countsNow(connection);
        } finally {
          await connection.end().catch(() => {});
        }
        let filesOk = 0;
        for (const file of manifest.files.filter((item) => areas.includes(item.area))) {
          const data = await readFile(join(folderOf(file.area), ...file.path.split('/'))).catch(() => null);
          if (data && data.length === file.bytes && sha256(data) === file.sha256) filesOk += 1;
        }
        const expectedFiles = manifest.files.filter((item) => areas.includes(item.area)).length;
        return {
          rowsChecked: manifest.tables.reduce((sum, table) => sum + table.rows, 0),
          tables: manifest.tables.length,
          counts: summary.counts.map((item) => ({ key: item.key, label: item.label, expected: item.file, found: now[item.key] })),
          files: { expected: expectedFiles, found: filesOk },
          photosKept: !manifest.photos,
          problems,
        };
      } finally {
        for (const [, incoming] of staged) await rm(incoming, { recursive: true, force: true }).catch(() => {});
        busy = false;
        await rm(dir, { recursive: true, force: true }).catch(() => {});
        pending = null;
      }
    },
  };
}
