// What a backup file holds: one JSON-lines file per table, the uploaded files, and a manifest that
// lists every part with its size and fingerprint.
import { createHash } from 'node:crypto';

export const APP = 'quiz-app';
export const FORMAT = 1;

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** A value as the backup holds it. Dates and JSON arrive as text already; binary is base64. */
const encode = (value) => (Buffer.isBuffer(value) ? { b64: value.toString('base64') } : value);
const decode = (value) => (value !== null && typeof value === 'object' ? Buffer.from(value.b64, 'base64') : value);

/** The column names on the first line, then one row per line. */
export function tableText(columns, rows) {
  return `${[columns, ...rows.map((row) => row.map(encode))].map((line) => JSON.stringify(line)).join('\n')}\n`;
}

export function readTable(text) {
  const lines = text.split('\n');
  if (lines.at(-1) !== '') throw new Error('the table file is cut short');
  lines.pop();
  const [columns, ...rows] = lines.map((line) => JSON.parse(line));
  if (!Array.isArray(columns) || !columns.every((name) => typeof name === 'string')) throw new Error('the table file has no column names');
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== columns.length) throw new Error('a row has the wrong number of values');
  }
  return { columns, rows: rows.map((row) => row.map(decode)) };
}

/** JSON with its keys in a fixed order, so two databases that space it differently still compare equal. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

/** One row as text that is equal exactly when the stored values are equal. */
export function canonicalRow(row, isJson) {
  return JSON.stringify(row.map((value, i) => {
    if (value === null || value === undefined) return null;
    if (Buffer.isBuffer(value)) return `b64:${value.toString('base64')}`;
    if (isJson[i]) return stable(JSON.parse(value));
    return String(value);
  }));
}

/**
 * The statements in a migration that change rows rather than tables. A backup from before that migration
 * gets them replayed after its rows are put back.
 * shortcut: data changes in migrations must be plain UPDATE, INSERT or DELETE statements ending in ";" at a line end.
 */
export function dataStatements(sql) {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;[ \t]*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter((statement) => /^(UPDATE|INSERT|DELETE|REPLACE)\b/i.test(statement));
}

/** Names inside the zip. Files keep the folders they had, but nothing may climb out of them. */
export const TABLE_ENTRY = /^tables\/([a-z0-9_]+)\.jsonl$/;
export const FILE_ENTRY = /^files\/(photos|files)\/(.+)$/;
export const safePath = (path) => path.split('/').every((part) => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..');
