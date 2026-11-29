// SQL for proctoring events and photos. Times are always passed in as UTC, never taken from the database clock.
import { marks } from '../../lib/sql.js';

const json = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

/** The WHERE for a set of photos: all, one quiz's, or those older than a moment. */
function photoFilter({ quizId = null, before = null }) {
  const clauses = [];
  const params = [];
  if (quizId) {
    clauses.push('c.attempt_id IN (SELECT id FROM test_attempts WHERE test_id = ?)');
    params.push(quizId);
  }
  if (before) {
    clauses.push('c.created_at < ?');
    params.push(before);
  }
  return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export function proctoringModel(db) {
  return {
    /* ---------- While the exam runs ---------- */
    async event(connection, attemptId, type, detail, at) {
      await connection.execute('INSERT INTO proctor_events (attempt_id, type, detail, created_at) VALUES (?, ?, ?, ?)',
        [attemptId, type, detail ? JSON.stringify(detail) : null, at]);
    },

    async cameraLost(connection, attemptId) {
      await connection.execute('UPDATE test_attempts SET cam_ok = 0 WHERE id = ?', [attemptId]);
    },

    async photoCount(connection, attemptId) {
      const [[row]] = await connection.execute('SELECT COUNT(*) AS n FROM proctor_captures WHERE attempt_id = ?', [attemptId]);
      return row.n;
    },

    async storedBytes(connection = db) {
      const [[row]] = await connection.execute('SELECT COALESCE(SUM(bytes), 0) AS n FROM proctor_captures');
      return Number(row.n);
    },

    async addPhoto(connection, { attemptId, reason, fileName, bytes, at }) {
      await connection.execute('INSERT INTO proctor_captures (attempt_id, file_name, bytes, reason, created_at) VALUES (?, ?, ?, ?, ?)',
        [attemptId, fileName, bytes, reason, at]);
    },

    /* ---------- Review ---------- */
    /** Proctored quizzes that someone has taken, newest first. */
    async quizzes() {
      const [rows] = await db.query(
        `SELECT t.id, t.title, s.name AS subject, t.proctored,
                COUNT(a.id) AS attempts, SUM(a.violations > 0) AS warned,
                (SELECT COUNT(*) FROM proctor_captures c JOIN test_attempts x ON x.id = c.attempt_id WHERE x.test_id = t.id) AS photos
           FROM tests t
           JOIN test_attempts a ON a.test_id = t.id
           LEFT JOIN subjects s ON s.id = t.subject_id
          WHERE t.deleted_at IS NULL AND t.proctored <> 'off'
          GROUP BY t.id, t.title, s.name, t.proctored, t.created_at
          ORDER BY t.created_at DESC, t.id DESC LIMIT 100`,
      );
      return rows.map((row) => ({ ...row, warned: Number(row.warned) }));
    },

    /** Every attempt of one quiz, or one attempt, with what is needed to judge it. */
    async attempts({ quizId = null, attemptId = null }) {
      const [rows] = await db.execute(
        `SELECT a.id, a.test_id AS quizId, a.user_id AS userId, u.reg_id AS regId, u.name, u.year, a.attempt_no AS attemptNo,
                a.started_at AS startedAt, a.submitted_at AS submittedAt, a.reason, a.violations, a.cam_ok AS camOk,
                a.score, a.total, a.paper, a.state
           FROM test_attempts a JOIN users u ON u.id = a.user_id
          WHERE ${attemptId ? 'a.id = ?' : 'a.test_id = ?'}
          ORDER BY u.reg_id, a.attempt_no`,
        [attemptId ?? quizId],
      );
      return rows.map((row) => ({ ...row, paper: json(row.paper), state: json(row.state) }));
    },

    async eventsOfQuiz(quizId) {
      const [rows] = await db.execute(
        `SELECT e.attempt_id AS attemptId, e.type, COUNT(*) AS n
           FROM proctor_events e JOIN test_attempts a ON a.id = e.attempt_id WHERE a.test_id = ?
          GROUP BY e.attempt_id, e.type`,
        [quizId],
      );
      return rows;
    },

    async photoCounts(quizId) {
      const [rows] = await db.execute(
        `SELECT c.attempt_id AS attemptId, COUNT(*) AS n
           FROM proctor_captures c JOIN test_attempts a ON a.id = c.attempt_id WHERE a.test_id = ?
          GROUP BY c.attempt_id`,
        [quizId],
      );
      return new Map(rows.map((row) => [row.attemptId, row.n]));
    },

    async timeline(attemptId) {
      const [rows] = await db.execute('SELECT type, detail, created_at AS at FROM proctor_events WHERE attempt_id = ? ORDER BY created_at, id', [attemptId]);
      return rows.map((row) => ({ ...row, detail: json(row.detail) }));
    },

    async photosOf(attemptId) {
      const [rows] = await db.execute('SELECT id, reason, bytes, created_at AS at FROM proctor_captures WHERE attempt_id = ? ORDER BY created_at, id', [attemptId]);
      return rows;
    },

    async photoFile(id) {
      const [rows] = await db.execute('SELECT file_name AS fileName FROM proctor_captures WHERE id = ?', [id]);
      return rows[0]?.fileName ?? null;
    },

    /* ---------- Storage ---------- */
    async usage(filter = {}) {
      const { sql, params } = photoFilter(filter);
      const [[row]] = await db.execute(`SELECT COUNT(*) AS count, COALESCE(SUM(c.bytes), 0) AS bytes, MIN(c.created_at) AS oldest FROM proctor_captures c ${sql}`, params);
      return { count: row.count, bytes: Number(row.bytes), oldest: row.oldest };
    },

    /** What the backup zip lists, without the pictures themselves. */
    async manifest(filter) {
      const { sql, params } = photoFilter(filter);
      const [rows] = await db.execute(
        `SELECT c.id, c.file_name AS fileName, c.reason, c.bytes, c.created_at AS at, t.id AS quizId, t.title AS quiz, u.reg_id AS regId, u.name, a.attempt_no AS attemptNo
           FROM proctor_captures c
           JOIN test_attempts a ON a.id = c.attempt_id
           JOIN tests t ON t.id = a.test_id
           JOIN users u ON u.id = a.user_id
           ${sql} ORDER BY t.id, u.reg_id, c.created_at, c.id`,
        params,
      );
      return rows;
    },

    /** Deletes the rows and returns the file names that went with them. */
    async removePhotos(filter) {
      const { sql, params } = photoFilter(filter);
      const [rows] = await db.execute(`SELECT c.id, c.file_name AS fileName FROM proctor_captures c ${sql}`, params);
      for (let start = 0; start < rows.length; start += 500) {
        const ids = rows.slice(start, start + 500).map((row) => row.id);
        await db.execute(`DELETE FROM proctor_captures WHERE id IN (${marks(ids)})`, ids);
      }
      return rows.map((row) => row.fileName);
    },

    /** Every file a row points to, and which attempts still exist: for clearing left-over files. */
    async filesInUse() {
      const [rows] = await db.query('SELECT file_name AS fileName FROM proctor_captures');
      return new Set(rows.map((row) => row.fileName));
    },

    async attemptsIn(ids) {
      if (!ids.length) return new Set();
      const [rows] = await db.execute(`SELECT id FROM test_attempts WHERE id IN (${marks(ids)})`, ids);
      return new Set(rows.map((row) => row.id));
    },
  };
}
