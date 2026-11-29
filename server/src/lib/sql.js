/** A JSON column's value. MySQL hands it back already read; MariaDB hands back the text. */
export function fromJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value; // already read: a plain string such as a saved mode
  }
}

/** `?, ?, ?` for an IN list. */
export const marks = (list) => list.map(() => '?').join(', ');

/** Makes user text safe inside LIKE, so % and _ are matched literally. */
export const likeText = (value) => `%${String(value).replace(/[\\%_]/g, '\\$&')}%`;

/** Page number and size from the query string, bounded. */
export function paging(query, { size = 20, max = 100 } = {}) {
  const page = Math.max(1, Math.min(100000, Number.parseInt(query.page, 10) || 1));
  const limit = Math.max(1, Math.min(max, Number.parseInt(query.limit, 10) || size));
  return { page, limit, offset: (page - 1) * limit };
}

/** Runs `work` in a transaction and retries when the database reports a deadlock. */
export async function withTransaction(db, work, { attempts = 3 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback().catch(() => {});
      const retry = error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT';
      if (!retry || attempt >= attempts) throw error;
      await new Promise((done) => setTimeout(done, 20 * attempt + Math.random() * 30));
    } finally {
      connection.release();
    }
  }
}

export const isDuplicate = (error) => error?.code === 'ER_DUP_ENTRY';
