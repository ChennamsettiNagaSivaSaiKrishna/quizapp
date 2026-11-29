import { HttpError } from '../lib/httpError.js';
import { COOKIE } from '../modules/auth/session.js';

export function authMiddleware(sessions) {
  /** A valid session, even if the password must still be changed. */
  async function requireSession(req, res, next) {
    const user = await sessions.resolve(req.cookies?.[COOKIE]);
    if (!user) {
      sessions.clear(res);
      throw new HttpError(401, 'signed_out', 'Please sign in');
    }
    req.user = user;
    next();
  }

  /** For every other route: signed in AND no pending password change. */
  function requirePasswordSet(req, res, next) {
    if (req.user.must_change_password) {
      throw new HttpError(403, 'password_change_required', 'Change your password to continue');
    }
    next();
  }

  const requireRole = (role) => (req, res, next) => {
    if (req.user.role !== role) throw new HttpError(403, 'forbidden', 'You do not have access to this');
    next();
  };

  return { requireSession, requirePasswordSet, requireRole };
}
