// A signed-in person's own details. Name, ID, year and section are set by faculty.
import { Router } from 'express';
import { fromJson } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { readAvatar } from './avatar.js';

export function profileRoutes(db, sessions) {
  const router = Router();

  const load = async (userId) => {
    const [[row]] = await db.execute(
      `SELECT u.reg_id AS regId, u.name, u.role, u.year, s.name AS section, p.email, p.phone, p.avatar, p.anonymous
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         LEFT JOIN sections s ON s.id = u.section_id
        WHERE u.id = ?`,
      [userId],
    );
    return { ...row, avatar: fromJson(row.avatar), anonymous: Boolean(row.anonymous) };
  };

  router.get('/', async (req, res) => {
    res.json(await load(req.user.id));
  });

  router.patch('/', async (req, res) => {
    const body = req.body ?? {};
    const columns = {};
    if ('email' in body) columns.email = v.email(body.email);
    if ('phone' in body) columns.phone = v.phone(body.phone);
    if ('avatar' in body) {
      const avatar = readAvatar(body.avatar);
      columns.avatar = avatar ? JSON.stringify(avatar) : null;
    }
    if ('anonymous' in body) columns.anonymous = v.bool(body.anonymous, 'Anonymous') ? 1 : 0;
    const names = Object.keys(columns); // from the list above, never from the request
    if (!names.length) throw v.bad('Nothing to change');
    const values = names.map((name) => columns[name]);
    await db.execute(
      `INSERT INTO user_profiles (user_id, ${names.join(', ')}) VALUES (?, ${names.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${names.map((name) => `${name} = ?`).join(', ')}`,
      [req.user.id, ...values, ...values],
    );
    sessions.forget(req.user.id);
    res.json(await load(req.user.id));
  });

  return router;
}
