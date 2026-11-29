// SQL for student and faculty accounts. Every query is scoped to one role.
import { likeText, marks } from '../../lib/sql.js';

const FIELDS = `
  u.id, u.reg_id AS regId, u.name, u.year, u.section_id AS sectionId, s.name AS section, p.email, p.phone, u.active,
  u.must_change_password AS mustChangePassword, u.last_login_at AS lastLoginAt, u.deleted_at AS deletedAt`;

const FROM = `
  FROM users u
  LEFT JOIN user_profiles p ON p.user_id = u.id
  LEFT JOIN sections s ON s.id = u.section_id`;

function where(role, { search, year, section, status }) {
  const clauses = ['u.role = ?'];
  const params = [role];
  if (status === 'deleted') clauses.push('u.deleted_at IS NOT NULL');
  else {
    clauses.push('u.deleted_at IS NULL');
    if (status === 'active') clauses.push('u.active = 1');
    if (status === 'inactive') clauses.push('u.active = 0');
  }
  if (year) {
    clauses.push('u.year = ?');
    params.push(year);
  }
  if (section === 'none') clauses.push('u.section_id IS NULL');
  else if (section) {
    clauses.push('u.section_id = ?');
    params.push(section);
  }
  if (search) {
    const like = likeText(search);
    clauses.push('(u.reg_id LIKE ? OR u.name LIKE ? OR p.phone LIKE ?)');
    params.push(like, like, like);
  }
  return { sql: `WHERE ${clauses.join(' AND ')}`, params };
}

const shape = (row) => ({ ...row, active: Boolean(row.active), mustChangePassword: Boolean(row.mustChangePassword) });

export function accountsModel(db) {
  return {
    async list(role, filters, { limit, offset }) {
      const { sql, params } = where(role, filters);
      const [rows] = await db.execute(`SELECT ${FIELDS} ${FROM} ${sql} ORDER BY u.reg_id LIMIT ? OFFSET ?`, [...params, String(limit), String(offset)]);
      const [[{ total }]] = await db.execute(`SELECT COUNT(*) AS total ${FROM} ${sql}`, params);
      return { items: rows.map(shape), total };
    },

    async ids(role, filters, max) {
      const { sql, params } = where(role, filters);
      const [rows] = await db.execute(`SELECT u.id ${FROM} ${sql} ORDER BY u.reg_id LIMIT ?`, [...params, String(max)]);
      return rows.map((row) => row.id);
    },

    async find(role, id, connection = db) {
      const [rows] = await connection.execute(`SELECT ${FIELDS} ${FROM} WHERE u.role = ? AND u.id = ?`, [role, id]);
      return rows[0] ? shape(rows[0]) : null;
    },

    async findMany(role, ids, connection = db) {
      const [rows] = await connection.execute(`SELECT ${FIELDS} ${FROM} WHERE u.role = ? AND u.id IN (${marks(ids)}) ORDER BY u.reg_id`, [role, ...ids]);
      return rows.map(shape);
    },

    /** Every section, to turn a name in a form or a sheet into the section it means. */
    async sections() {
      const [rows] = await db.query('SELECT id, year, name FROM sections');
      return rows;
    },

    /** Keeps a section only for those whose year it still belongs to. */
    async dropOtherYearSections(connection, ids) {
      await connection.execute(
        `UPDATE users u LEFT JOIN sections s ON s.id = u.section_id SET u.section_id = NULL
          WHERE u.id IN (${marks(ids)}) AND (s.year IS NULL OR u.year IS NULL OR s.year <> u.year)`,
        ids,
      );
    },

    /** reg_id -> deleted? for the ids already taken (by any role). */
    async taken(regIds) {
      if (!regIds.length) return new Map();
      const [rows] = await db.execute(`SELECT reg_id, deleted_at FROM users WHERE reg_id IN (${marks(regIds)})`, regIds);
      return new Map(rows.map((row) => [row.reg_id.toUpperCase(), Boolean(row.deleted_at)]));
    },

    async insert(connection, role, account, passwordHash, mustChange = true) {
      const [result] = await connection.execute(
        'INSERT INTO users (reg_id, role, name, year, section_id, password_hash, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [account.regId, role, account.name, account.year ?? null, account.sectionId ?? null, passwordHash, mustChange ? 1 : 0],
      );
      if (account.email || account.phone) await this.saveContact(connection, result.insertId, account);
      return result.insertId;
    },

    async saveContact(connection, userId, { email, phone }) {
      await connection.execute(
        'INSERT INTO user_profiles (user_id, email, phone) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE email = ?, phone = ?',
        [userId, email ?? null, phone ?? null, email ?? null, phone ?? null],
      );
    },

    async update(connection, ids, columns) {
      const names = Object.keys(columns); // column names come from our code, never from the request
      if (!names.length) return;
      await connection.execute(
        `UPDATE users SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id IN (${marks(ids)})`,
        [...names.map((name) => columns[name]), ...ids],
      );
    },

    /** Ends every session of these accounts. */
    async revoke(connection, ids) {
      await connection.execute(
        `INSERT INTO user_revocations (user_id, token_version, revoked_at)
           SELECT id, 1, UTC_TIMESTAMP() FROM users WHERE id IN (${marks(ids)})
         ON DUPLICATE KEY UPDATE token_version = token_version + 1, revoked_at = UTC_TIMESTAMP()`,
        ids,
      );
    },

    async softDelete(connection, ids) {
      await connection.execute(`UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE deleted_at IS NULL AND id IN (${marks(ids)})`, ids);
    },

    async purge(connection, ids) {
      await connection.execute(`DELETE FROM users WHERE id IN (${marks(ids)})`, ids);
    },

    /** What deleting forever would erase. */
    async footprint(ids) {
      const [[row]] = await db.execute(
        `SELECT (SELECT COUNT(*) FROM test_attempts WHERE user_id IN (${marks(ids)})) AS attempts,
                (SELECT COUNT(*) FROM user_badges WHERE user_id IN (${marks(ids)})) AS badges`,
        [...ids, ...ids],
      );
      return row;
    },

    /** Locks the working faculty accounts so two removals cannot both succeed. */
    async lockActiveFaculty(connection) {
      const [rows] = await connection.query("SELECT id FROM users WHERE role = 'faculty' AND active = 1 AND deleted_at IS NULL ORDER BY id FOR UPDATE");
      return rows.map((row) => row.id);
    },
  };
}
