// The one place that talks to Codeforces. Its API is public and allows one request every two
// seconds, so requests wait their turn here. Only a student's handle is ever sent.
import { HttpError } from '../../lib/httpError.js';

const busy = () => {
  const error = new HttpError(503, 'busy', 'Codeforces is busy. Try again in a minute.');
  error.retryAfter = 10;
  return error;
};
const unreachable = () => new HttpError(502, 'codeforces', 'Codeforces could not be reached. Try again later.');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function createCodeforces({ base = 'https://codeforces.com/api', gapMs = 2100, maxWaiting = 15, timeoutMs = 10_000, fetchFn = fetch } = {}) {
  let chain = Promise.resolve();
  let waiting = 0;
  let last = 0;

  function inTurn(work) {
    if (waiting >= maxWaiting) return Promise.reject(busy());
    waiting += 1;
    const run = chain.then(async () => {
      const wait = last + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      return work();
    });
    chain = run.catch(() => {});
    return run.finally(() => {
      waiting -= 1;
    });
  }

  async function call(path) {
    let body;
    try {
      const res = await fetchFn(`${base}/${path}`, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' } });
      body = await res.json();
    } catch {
      throw unreachable();
    }
    if (body?.status === 'OK') return body.result;
    const comment = String(body?.comment ?? '');
    if (/not found/i.test(comment)) throw new HttpError(404, 'no_handle', 'Codeforces has no user with that name');
    if (/limit/i.test(comment)) throw busy();
    throw unreachable();
  }

  return {
    /** The newest submissions of one user. */
    async submissions(name, count = 50) {
      const result = await inTurn(() => call(`user.status?handle=${encodeURIComponent(name)}&from=1&count=${count}`));
      if (!Array.isArray(result)) throw unreachable();
      return result;
    },
  };
}
