import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import mysql from 'mysql2/promise';
import { loadConfig } from '../config.js';

const here = new URL('./', import.meta.url);

/** Every migration this version of the app knows, in the order they run. */
export async function migrationList() {
  const list = [{ name: '001_schema', url: new URL('schema.sql', here) }];
  // Later changes go in db/migrations/002_name.sql and run once, in name order.
  const files = await readdir(new URL('migrations/', here)).catch(() => []);
  for (const file of files.filter((f) => f.endsWith('.sql')).sort()) {
    list.push({ name: file.replace(/\.sql$/, ''), url: new URL(`migrations/${file}`, here) });
  }
  return list;
}

export async function migrate(databaseUrl, log = () => {}) {
  const connection = await mysql.createConnection({ uri: databaseUrl, multipleStatements: true, timezone: 'Z' });
  try {
    // Only one process may migrate at a time (a redeploy can overlap).
    const [[lock]] = await connection.query("SELECT GET_LOCK('quiz_migrate', 30) AS ok");
    if (lock.ok !== 1) throw new Error('Another migration is running');
    await connection.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(100) NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    );
    const [rows] = await connection.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));
    for (const { name, url } of await migrationList()) {
      if (applied.has(name)) continue;
      await connection.query(await readFile(url, 'utf8'));
      await connection.execute('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
      log(`applied ${name}`);
    }
  } finally {
    await connection.end(); // also releases the lock
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  migrate(loadConfig().databaseUrl, console.log)
    .then(() => console.log('database is up to date'))
    .catch((error) => {
      console.error(`migration failed: ${error.message}`);
      process.exit(1);
    });
}
