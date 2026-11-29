const SELECT_USER = `
  SELECT u.id, u.reg_id, u.role, u.name, u.year, u.password_hash,
         u.must_change_password, u.active, u.deleted_at, COALESCE(r.token_version, 0) AS token_version, p.avatar
    FROM users u
    LEFT JOIN user_revocations r ON r.user_id = u.id
    LEFT JOIN user_profiles p ON p.user_id = u.id`;

export function authModel(db) {
  return {
    async findByRegId(regId) {
      const [rows] = await db.execute(`${SELECT_USER} WHERE u.reg_id = ?`, [regId]);
      return rows[0] || null;
    },
    async findById(id) {
      const [rows] = await db.execute(`${SELECT_USER} WHERE u.id = ?`, [id]);
      return rows[0] || null;
    },
    async touchLogin(id) {
      await db.execute('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [id]);
    },
    /** Stores the new password and ends every existing session, in one transaction. */
    async setPassword(id, hash, previousHash) {
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        const [result] = await connection.execute(
          'UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ? AND password_hash = ?',
          [hash, id, previousHash],
        );
        if (result.affectedRows !== 1) {
          await connection.rollback();
          return false;
        }
        await connection.execute(
          `INSERT INTO user_revocations (user_id, token_version, revoked_at) VALUES (?, 1, UTC_TIMESTAMP())
           ON DUPLICATE KEY UPDATE token_version = token_version + 1, revoked_at = UTC_TIMESTAMP()`,
          [id],
        );
        await connection.commit();
        return true;
      } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
      } finally {
        connection.release();
      }
    },
  };
}
