import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createQueue } from './queue.js';

const scryptAsync = promisify(scrypt);

// OWASP scrypt option: 32 MB per hash, which fits a small container.
const PARAMS = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LENGTH = 32;
const MAX_MEMORY = 64 * 1024 * 1024;

// Two at a time caps memory near 64 MB; the rest wait, then get 503 + Retry-After. A server with more
// processor cores signs a class in faster with HASH_WORKERS raised (32 MB of memory for each).
let queue;
function inTurn(job) {
  // Made at first use, after the settings file has been read.
  const workers = Math.min(16, Math.max(1, Math.trunc(Number(process.env.HASH_WORKERS)) || 2));
  queue ??= createQueue({ concurrency: workers, maxWaiting: 60 });
  return queue(job);
}

const derive = (password, salt, { N, r, p }) =>
  inTurn(() => scryptAsync(password, salt, KEY_LENGTH, { N, r, p, maxmem: MAX_MEMORY }));

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, PARAMS);
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, key] = String(stored).split('$');
  if (scheme !== 'scrypt' || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
