import { randomBytes } from 'node:crypto';
import { HttpError } from '../../lib/httpError.js';
import { createFailureLimiter } from '../../lib/failureLimiter.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { passwordProblem } from '../../lib/passwordRules.js';
import { normaliseRegId } from '../../lib/regId.js';
import { fromJson } from '../../lib/sql.js';

export const publicUser = (user) => ({
  id: user.id,
  regId: user.reg_id,
  name: user.name,
  role: user.role,
  year: user.year,
  mustChangePassword: Boolean(user.must_change_password),
  avatar: fromJson(user.avatar) ?? null,
});

const wrongCredentials = () => new HttpError(401, 'bad_credentials', 'Wrong ID or password');

export function authService({ config, model, sessions }) {
  const limiter = createFailureLimiter();
  // Checked when the ID does not exist, so both cases take the same time.
  let dummy;
  const dummyHash = () => (dummy ??= hashPassword(randomBytes(12).toString('hex')).catch((error) => {
    dummy = undefined;
    throw error;
  }));

  return {
    async login({ regId, password, ip }) {
      if (typeof regId !== 'string' || typeof password !== 'string' || !password || password.length > 72) {
        throw new HttpError(400, 'bad_request', 'Enter your ID and password');
      }
      const id = normaliseRegId(regId);
      const attempt = limiter.begin(ip, id ?? 'invalid');
      try {
        const user = id ? await model.findByRegId(id) : null;
        const ok = await verifyPassword(password, user ? user.password_hash : await dummyHash());
        if (!ok || !user || !user.active || user.deleted_at) {
          attempt.fail();
          throw wrongCredentials();
        }
        attempt.succeed();
        await model.touchLogin(user.id);
        return user;
      } finally {
        attempt.cancel(); // no effect if already counted
      }
    },

    async changePassword({ user, currentPassword, newPassword, ip }) {
      if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 72) {
        throw new HttpError(400, 'bad_request', 'Enter your current password');
      }
      const attempt = limiter.begin(ip, user.reg_id);
      try {
        const fresh = await model.findById(user.id);
        if (!(await verifyPassword(currentPassword, fresh.password_hash))) {
          attempt.fail();
          throw new HttpError(400, 'wrong_password', 'Your current password is not correct');
        }
        attempt.succeed();
        const problem = passwordProblem(newPassword, { regId: fresh.reg_id, forbidden: [config.defaultPassword, currentPassword] });
        if (problem) throw new HttpError(400, 'weak_password', problem);
        const saved = await model.setPassword(user.id, await hashPassword(newPassword), fresh.password_hash);
        if (!saved) throw new HttpError(409, 'conflict', 'Your password just changed. Sign in again.');
        sessions.forget(user.id);
        return model.findById(user.id);
      } finally {
        attempt.cancel();
      }
    },
  };
}
