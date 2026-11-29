// Which site a problem link belongs to, and how solves earn XP. Nothing here touches the network.
import * as v from '../../lib/validate.js';
import { dayOf } from '../rewards/rules.js';
import { webAddress } from '../teams/learning.rules.js';

export const CODING_XP = 15;
export const MAX_PROBLEMS = 500;
/** Screenshots: how many go with one solve, how big each may be, and how long they are kept after a decision. */
export const SHOTS_MAX = 3;
export const SHOT_BYTES = 600 * 1024;
export const SHOT_DAYS = 30;
/** The most one student's kept screenshots may take on disk. */
export const STUDENT_SHOT_BYTES = 40 * 1024 * 1024;
export const DESCRIPTION_MAX = 5000;
export const CHALLENGE_MS = 10 * 60_000;
/** Easy, long-standing problems used to show that a Codeforces account is yours. */
export const CHALLENGES = ['4-A', '50-A', '71-A', '158-A', '231-A'];

export const PLATFORMS = { codeforces: 'Codeforces', leetcode: 'LeetCode', codechef: 'CodeChef', hackerrank: 'HackerRank', geeksforgeeks: 'GeeksforGeeks' };
const HOSTS = { 'leetcode.com': 'leetcode', 'codechef.com': 'codechef', 'hackerrank.com': 'hackerrank', 'geeksforgeeks.org': 'geeksforgeeks' };
const CODEFORCES_HOSTS = new Set(['codeforces.com', 'mirror.codeforces.com', 'm1.codeforces.com', 'm2.codeforces.com', 'm3.codeforces.com']);

/** Done after its deadline day, as that day is counted at the college. */
export const isLate = (due, moment, timeZone) => Boolean(due) && dayOf(moment, timeZone) > due;

export const platformName = (problem) => {
  if (problem.platform === 'own') return 'Written problem';
  return PLATFORMS[problem.platform] ?? new URL(problem.url).hostname.replace(/^www\./, '');
};

export const challengeUrl = (key) => {
  const [contest, index] = key.split('-');
  return `https://codeforces.com/problemset/problem/${contest}/${index}`;
};

/** "4-A": the same for every way of linking to one Codeforces problem. */
export const codeforcesKey = (contestId, index) => `${contestId}-${String(index).toUpperCase()}`;

/**
 * Reads a problem link. Only a Codeforces problem can be checked by the app (`auto`);
 * everything else is recorded when the lead or faculty confirms it.
 */
export function readProblemLink(value) {
  const url = new URL(webAddress(value, 'Problem link'));
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');

  if (CODEFORCES_HOSTS.has(host)) {
    const match = path.match(/^\/(?:problemset\/problem\/(\d+)\/([A-Za-z]\d?)|(?:contest|gym)\/(\d+)\/problem\/([A-Za-z]\d?))$/);
    if (!match) throw v.bad('Link to one Codeforces problem, like codeforces.com/problemset/problem/4/A');
    const contest = Number(match[1] ?? match[3]);
    const index = (match[2] ?? match[4]).toUpperCase();
    return {
      platform: 'codeforces',
      key: `cf:${codeforcesKey(contest, index)}`,
      url: contest >= 100000 ? `https://codeforces.com/gym/${contest}/problem/${index}` : `https://codeforces.com/problemset/problem/${contest}/${index}`,
      title: `Codeforces ${contest}${index}`,
    };
  }

  const platform = Object.entries(HOSTS).find(([site]) => host === site || host.endsWith(`.${site}`))?.[1] ?? 'other';
  const key = `${platform}:${host}${path}`;
  if (key.length > 300) throw v.bad('That link is too long. Copy the problem’s own address.');
  // "two-sum" reads as "Two sum".
  const last = path.split('/').filter((part) => part && !['problems', 'problem', 'description', 'challenges'].includes(part)).at(-1) ?? host;
  const words = last.replace(/[-_]+/g, ' ').replace(/%[0-9A-Fa-f]{2}/g, ' ').trim() || host;
  return { platform, key, url: url.href, title: (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 160) };
}

export function handle(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z0-9_.-]{3,24}$/.test(name)) throw v.bad('A Codeforces name is 3 to 24 letters, numbers, dots, - or _');
  return name;
}

/**
 * What a student's submissions say about one problem. XP is only for work done
 * after the problem was added to the list.
 */
export function solvedFrom(submissions, problemKey, addedAt) {
  const accepted = submissions
    .filter((s) => s.verdict === 'OK' && s.problem && `cf:${codeforcesKey(s.problem.contestId, s.problem.index)}` === problemKey)
    .map((s) => s.creationTimeSeconds * 1000)
    .sort((a, b) => a - b);
  if (!accepted.length) return null;
  const since = accepted.find((time) => time >= addedAt.getTime());
  return { at: new Date(since ?? accepted[0]), earns: since !== undefined };
}

/** The text of a problem, with its line breaks. Null when blank and not required. */
export function description(value, { required = false } = {}) {
  const clean = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  if (!clean) {
    if (required) throw v.bad('Write the problem');
    return null;
  }
  if (clean.length > DESCRIPTION_MAX) throw v.bad(`The description is longer than ${DESCRIPTION_MAX} characters`);
  // Line breaks and tabs stay; other control characters do not.
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(clean)) throw v.bad('The description has characters that are not allowed');
  return clean;
}

/** What a file is, judged by how it starts, never by its name or what the browser says. */
const PICTURES = [
  { mime: 'image/png', ext: 'png', is: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', ext: 'jpg', is: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/webp', ext: 'webp', is: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
];

/**
 * The screenshots sent with a solve: `[{ data: base64, source: sha256 of the student's own file }]`.
 * `source` only helps to notice copies, so nothing is decided by it.
 */
export function readPictures(list) {
  if (!Array.isArray(list) || !list.length) throw v.bad('Add at least one screenshot');
  if (list.length > SHOTS_MAX) throw v.bad(`At most ${SHOTS_MAX} screenshots`);
  return list.map((item) => {
    const data = typeof item?.data === 'string' ? Buffer.from(item.data, 'base64') : Buffer.alloc(0);
    if (data.length > SHOT_BYTES) throw v.bad('One screenshot is too large');
    const kind = data.length >= 12 && PICTURES.find((p) => p.is(data));
    if (!kind) throw v.bad('Screenshots must be PNG, JPG or WebP pictures');
    const source = /^[0-9a-f]{64}$/.test(item.source ?? '') ? item.source : null;
    return { data, mime: kind.mime, ext: kind.ext, source };
  });
}
