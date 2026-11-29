// What a topic, a resource and a weekly update may contain. Nothing here touches the database or disk.
import * as v from '../../lib/validate.js';
import { addDays } from '../rewards/rules.js';
import { day, longText, MAX_MEMBERS } from './rules.js';

export const FILE_BYTES = 5 * 1024 * 1024;
export const TEAM_BYTES = 25 * 1024 * 1024;
export const MAX_RESOURCES = 100;
export const MAX_TOPICS = 100;
const MAX_LINKS = 5;
const MAX_TOPIC_PROBLEMS = 10;
export const STALE_DAYS = 7;

/** Only web addresses: nothing that runs when clicked. */
export function webAddress(value, label = 'Link') {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw v.bad(`${label} is required`);
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    throw v.bad(`${label} is not a web address`);
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname.includes('.') || url.username || url.password) {
    throw v.bad(`${label} is not a web address`);
  }
  if (url.href.length > 500) throw v.bad(`${label} is longer than 500 characters`);
  return url.href;
}

export function readTopic(body) {
  const links = body?.links ?? [];
  if (!Array.isArray(links)) throw v.bad('Links are not valid');
  const kept = links.filter((link) => typeof link !== 'string' || link.trim());
  if (kept.length > MAX_LINKS) throw v.bad(`Add at most ${MAX_LINKS} links`);
  if (!Array.isArray(body?.learnerIds) || !body.learnerIds.length) throw v.bad('Choose who learns it');
  const learnerIds = [...new Set(body.learnerIds.map((item) => v.id(item, 'Member')))];
  if (learnerIds.length > MAX_MEMBERS) throw v.bad('Too many learners');
  // Problems from the faculty's list that go with the topic.
  const problems = body.problemIds ?? [];
  if (!Array.isArray(problems)) throw v.bad('Coding problems are not valid');
  const problemIds = [...new Set(problems.map((item) => v.id(item, 'Problem')))];
  if (problemIds.length > MAX_TOPIC_PROBLEMS) throw v.bad(`Add at most ${MAX_TOPIC_PROBLEMS} coding problems`);
  return {
    problemIds,
    title: v.text(body.title, 'Topic', { max: 160 }),
    details: longText(body.details, 'Why', 2000),
    links: kept.map((link) => webAddress(link)),
    due: day(body.due),
    learnerIds,
  };
}

export const readUpdate = (body) => ({
  done: longText(body?.done, 'What you did', 1000, { required: true }),
  next: longText(body?.next, 'What is next', 1000, { required: true }),
  blocked: v.text(body?.blocked, 'What is blocking you', { max: 300, required: false }),
});

/** The Monday of the week a calendar day falls in. */
export const weekOf = (today) => addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));

/* ---------- Files ---------- */
const begins = (data, bytes, at = 0) => bytes.every((byte, i) => data[at + i] === byte);
const zip = (data) => begins(data, [0x50, 0x4b, 0x03, 0x04]);
const plainText = (data) => {
  if (data.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
};

// Documents, pictures, plain text and zips. No web pages, scripts or programs.
export const FILE_TYPES = {
  pdf: (data) => begins(data, [0x25, 0x50, 0x44, 0x46, 0x2d]),
  png: (data) => begins(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (data) => begins(data, [0xff, 0xd8, 0xff]),
  jpeg: (data) => begins(data, [0xff, 0xd8, 0xff]),
  webp: (data) => begins(data, [0x52, 0x49, 0x46, 0x46]) && begins(data, [0x57, 0x45, 0x42, 0x50], 8),
  docx: zip,
  xlsx: zip,
  pptx: zip,
  zip,
  txt: plainText,
  md: plainText,
  csv: plainText,
};

/** A safe name to show and to download as, and its type. The content must match the type. */
export function readFile(name, data) {
  const base = String(name ?? '').split(/[\\/]/).at(-1).replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').trim();
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
  if (!Object.hasOwn(FILE_TYPES, ext)) throw v.bad(`Choose one of: ${Object.keys(FILE_TYPES).join(', ')}`);
  if (!Buffer.isBuffer(data) || !data.length) throw v.bad('The file is empty');
  if (data.length > FILE_BYTES) throw v.bad('A file can be at most 5 MB');
  if (!FILE_TYPES[ext](data)) throw v.bad(`That is not really a .${ext} file`);
  const stem = base.slice(0, dot).slice(0, 150 - ext.length).trim() || 'file';
  return { fileName: `${stem}.${ext}`, ext, bytes: data.length };
}
