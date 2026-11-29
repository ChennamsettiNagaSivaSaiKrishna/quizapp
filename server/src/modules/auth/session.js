import jwt from 'jsonwebtoken';

export const COOKIE = 'quiz_session';
const LIFETIME_SEC = 12 * 60 * 60;
// How long a loaded account is trusted. Deactivate, delete or reset takes effect within this.
const CACHE_MS = 5000;

export function createSessions(config, model) {
  const cache = new Map(); // user id -> { user, until }

  const cookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.production,
    path: config.basePath || '/',
  };

  return {
    issue(res, user) {
      const token = jwt.sign({ sub: String(user.id), tv: user.token_version }, config.jwtSecret, {
        algorithm: 'HS256',
        expiresIn: LIFETIME_SEC,
      });
      res.cookie(COOKIE, token, { ...cookieOptions, maxAge: LIFETIME_SEC * 1000 });
    },
    clear(res) {
      res.clearCookie(COOKIE, cookieOptions);
    },
    /** Returns the current account for this cookie, or null. Role always comes from the database. */
    async resolve(token) {
      if (!token) return null;
      let claims;
      try {
        claims = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      } catch {
        return null;
      }
      const id = Number(claims.sub);
      let entry = cache.get(id);
      if (!entry || entry.until < Date.now() || entry.user?.token_version !== claims.tv) {
        entry = { user: await model.findById(id), until: Date.now() + CACHE_MS };
        cache.set(id, entry);
      }
      const { user } = entry;
      if (!user || !user.active || user.deleted_at || user.token_version !== claims.tv) return null;
      return user;
    },
    forget(id) {
      cache.delete(id);
    },
    /** After a restore every account may have changed. */
    forgetAll() {
      cache.clear();
    },
  };
}
