import { publicUser } from './auth.service.js';

export function authController({ service, sessions, visited = () => {} }) {
  return {
    async login(req, res) {
      const { regId, password } = req.body ?? {};
      const user = await service.login({ regId, password, ip: req.ip });
      sessions.issue(res, user);
      visited(user);
      res.json({ user: publicUser(user) });
    },
    me(req, res) {
      visited(req.user);
      res.json({ user: publicUser(req.user) });
    },
    logout(req, res) {
      sessions.clear(res);
      res.status(204).end();
    },
    async changePassword(req, res) {
      const { currentPassword, newPassword } = req.body ?? {};
      const user = await service.changePassword({ user: req.user, currentPassword, newPassword, ip: req.ip });
      // This device stays signed in with a new token; every other session is now invalid.
      sessions.issue(res, user);
      res.json({ user: publicUser(user) });
    },
  };
}
