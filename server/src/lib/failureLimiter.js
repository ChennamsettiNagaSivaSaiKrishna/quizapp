import { HttpError } from './httpError.js';

/**
 * Throttles FAILED sign-ins only: per account+IP, plus a generous per-IP cap
 * because a whole campus can share one address. In memory (single instance).
 */
export function createFailureLimiter({ windowMs = 5 * 60_000, perAccount = 10, perIp = 300, now = Date.now } = {}) {
  const failures = new Map(); // key -> timestamps
  const inFlight = new Map(); // account key -> attempts being checked right now

  const recent = (key) => {
    const list = (failures.get(key) || []).filter((time) => now() - time < windowMs);
    if (list.length) failures.set(key, list);
    else failures.delete(key);
    return list;
  };

  const refuse = (list) => {
    const retryAfter = Math.max(1, Math.ceil(((list[0] ?? now()) + windowMs - now()) / 1000));
    throw new HttpError(429, 'too_many_attempts', 'Too many failed sign-ins. Try again in a few minutes.', { retryAfter });
  };

  const sweep = setInterval(() => [...failures.keys()].forEach(recent), windowMs);
  sweep.unref();

  return {
    /** Reserves a slot before the password check, so parallel guesses cannot slip past. */
    begin(ip, account) {
      const accountKey = `a:${ip}:${account}`;
      const ipKey = `i:${ip}`;
      const byIp = recent(ipKey);
      if (byIp.length >= perIp) refuse(byIp);
      const byAccount = recent(accountKey);
      if (byAccount.length + (inFlight.get(accountKey) || 0) >= perAccount) refuse(byAccount);
      inFlight.set(accountKey, (inFlight.get(accountKey) || 0) + 1);

      let done = false;
      const release = () => {
        if (done) return false;
        done = true;
        const left = inFlight.get(accountKey) - 1;
        if (left > 0) inFlight.set(accountKey, left);
        else inFlight.delete(accountKey);
        return true;
      };
      return {
        fail() {
          if (!release()) return;
          for (const key of [accountKey, ipKey]) failures.set(key, [...recent(key), now()]);
        },
        succeed() {
          if (release()) failures.delete(accountKey);
        },
        cancel: release, // the check never finished (busy server): not a failure
      };
    },
  };
}
