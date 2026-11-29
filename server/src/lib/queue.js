import { HttpError } from './httpError.js';

/** Runs at most `concurrency` jobs; refuses with 503 once `maxWaiting` are queued. */
export function createQueue({ concurrency, maxWaiting }) {
  let running = 0;
  const waiting = [];

  const next = () => {
    if (running >= concurrency || waiting.length === 0) return;
    running += 1;
    const { job, resolve, reject } = waiting.shift();
    Promise.resolve()
      .then(job)
      .then(resolve, reject)
      .finally(() => {
        running -= 1;
        next();
      });
  };

  return function run(job) {
    if (running >= concurrency && waiting.length >= maxWaiting) {
      // Spread retries out so a whole class does not come back at the same instant.
      const retryAfter = 2 + Math.floor(Math.random() * 4);
      return Promise.reject(new HttpError(503, 'busy', 'Many people are signing in. Trying again shortly.', { retryAfter }));
    }
    return new Promise((resolve, reject) => {
      waiting.push({ job, resolve, reject });
      next();
    });
  };
}
