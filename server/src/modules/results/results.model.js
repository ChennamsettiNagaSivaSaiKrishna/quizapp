// SQL behind head counts, ranking, attempts, results and reports.
import { marks } from '../../lib/sql.js';
import { sectionAllows } from '../classes/placement.js';

const json = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

const IN_AUDIENCE = `(u.active = 1 AND u.deleted_at IS NULL AND (
  (t.visibility = 'all' AND (t.target_year IS NULL OR t.target_year = u.year) AND ${sectionAllows('t', 'u')})
  OR (t.visibility = 'selected' AND EXISTS (SELECT 1 FROM test_audience x WHERE x.test_id = t.id AND x.user_id = u.id))))`;

export function resultsModel(db) {
  return {
    /** Everyone who may take the quiz, plus anyone who already has. */
    async students(quizId) {
      const [rows] = await db.execute(
        `SELECT u.id, u.reg_id AS regId, u.name, u.year, u.section_id AS sectionId, c.name AS section,
                ${IN_AUDIENCE} AS inAudience, COALESCE(g.extra, 0) AS extra
           FROM tests t
           JOIN users u ON u.role = 'student'
           LEFT JOIN sections c ON c.id = u.section_id
           LEFT JOIN test_attempt_grants g ON g.test_id = t.id AND g.user_id = u.id
          WHERE t.id = ? AND (${IN_AUDIENCE} OR EXISTS (SELECT 1 FROM test_attempts a WHERE a.test_id = t.id AND a.user_id = u.id))
          ORDER BY u.reg_id`,
        [quizId],
      );
      return rows.map((row) => ({ ...row, inAudience: Boolean(row.inAudience), extra: Number(row.extra) }));
    },

    /** All attempts without their papers. `answered` is only worked out for open ones. */
    async attempts(quizId) {
      const [rows] = await db.execute(
        `SELECT id, user_id AS userId, attempt_no AS attemptNo, started_at AS startedAt, last_seen_at AS lastSeenAt,
                submitted_at AS submittedAt, reason, violations, score, total, counted,
                IF(submitted_at IS NULL, JSON_LENGTH(state, '$.answers'), NULL) AS answered,
                IF(submitted_at IS NULL, JSON_LENGTH(paper), NULL) AS asked
           FROM test_attempts WHERE test_id = ? ORDER BY attempt_no`,
        [quizId],
      );
      return rows.map((row) => ({ ...row, counted: Boolean(row.counted) }));
    },

    /** The counted (best) attempt of each student, with what they answered. */
    async countedPapers(quizIds) {
      if (!quizIds.length) return [];
      const [rows] = await db.execute(
        `SELECT test_id AS quizId, user_id AS userId, paper, state, submitted_at AS submittedAt
           FROM test_attempts WHERE test_id IN (${marks(quizIds)}) AND counted = 1`,
        quizIds,
      );
      return rows.map((row) => ({ ...row, paper: json(row.paper), state: json(row.state) }));
    },

    async questions(quizIds) {
      if (!quizIds.length) return [];
      const [rows] = await db.execute(
        `SELECT test_id AS quizId, id, position, kind, body, options, answer_idx AS answerIdx, accepted, match_case AS matchCase
           FROM questions WHERE test_id IN (${marks(quizIds)}) ORDER BY test_id, position, id`,
        quizIds,
      );
      return rows.map((row) => ({ ...row, options: json(row.options), accepted: json(row.accepted), matchCase: Boolean(row.matchCase) }));
    },

    /** Sets one student's extra attempts; the caller holds their row. */
    async setExtra(connection, quizId, userId, extra, byUserId) {
      if (!extra) return connection.execute('DELETE FROM test_attempt_grants WHERE test_id = ? AND user_id = ?', [quizId, userId]);
      return connection.execute(
        'INSERT INTO test_attempt_grants (test_id, user_id, extra, granted_by) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE extra = ?, granted_by = ?',
        [quizId, userId, extra, byUserId, extra, byUserId],
      );
    },

    /** Locks the student so a start and a grant cannot cross, then reads what they have. */
    async lockedUse(connection, quizId, userId) {
      await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
      const [[row]] = await connection.execute(
        `SELECT (SELECT COUNT(*) FROM test_attempts WHERE test_id = ? AND user_id = ?) AS used,
                COALESCE((SELECT extra FROM test_attempt_grants WHERE test_id = ? AND user_id = ?), 0) AS extra`,
        [quizId, userId, quizId, userId],
      );
      return { used: Number(row.used), extra: Number(row.extra) };
    },
  };
}
