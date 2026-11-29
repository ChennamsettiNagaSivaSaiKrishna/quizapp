// SQL for the student side. Every attempt query is tied to its owner by the service.
import { sectionAllows } from '../classes/placement.js';

const QUIZ = `
  t.id, t.title, s.name AS subject, t.status, t.duration_sec AS durationSec, t.min_submit_sec AS minSubmitSec,
  t.opens_at AS opensAt, t.closes_at AS closesAt, t.max_attempts AS maxAttempts, t.questions_per_student AS perStudent,
  t.shuffle_questions AS shuffleQuestions, t.shuffle_options AS shuffleOptions, t.allow_report AS allowReport,
  t.proctored, t.proctor_custom AS proctorCustom, t.show_leaderboard AS showLeaderboard, t.deleted_at AS deletedAt`;

// Is this student one of the quiz's takers? (u is the student's row.)
const IN_AUDIENCE = `(
  (t.visibility = 'all' AND (t.target_year IS NULL OR t.target_year = u.year) AND ${sectionAllows('t', 'u')})
  OR (t.visibility = 'selected' AND EXISTS (SELECT 1 FROM test_audience x WHERE x.test_id = t.id AND x.user_id = u.id)))`;

const FOR_STUDENT = `
  SELECT ${QUIZ}, ${IN_AUDIENCE} AS inAudience, COALESCE(g.extra, 0) AS extra,
         (SELECT COUNT(*) FROM questions q WHERE q.test_id = t.id) AS questionCount
    FROM tests t
    JOIN users u ON u.id = ?
    LEFT JOIN subjects s ON s.id = t.subject_id
    LEFT JOIN test_attempt_grants g ON g.test_id = t.id AND g.user_id = u.id`;

const ATTEMPT = `
  id, test_id AS testId, user_id AS userId, attempt_no AS attemptNo, started_at AS startedAt, last_seen_at AS lastSeenAt,
  submitted_at AS submittedAt, reason, violations, cam_ok AS camOk, score, total`;

const json = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
const quizShape = (row) => row && ({
  ...row,
  shuffleQuestions: Boolean(row.shuffleQuestions),
  shuffleOptions: Boolean(row.shuffleOptions),
  allowReport: Boolean(row.allowReport),
  showLeaderboard: Boolean(row.showLeaderboard),
  inAudience: Boolean(row.inAudience),
  extra: Number(row.extra), // MariaDB hands a computed number back as text
  proctorCustom: json(row.proctorCustom),
});
const attemptShape = (row) => row && ({ ...row, paper: json(row.paper), state: json(row.state) });

export function attemptsModel(db) {
  return {
    /** Quizzes the student can take now or later, plus any they have taken. */
    async quizzesFor(userId) {
      const [rows] = await db.execute(
        `${FOR_STUDENT}
          WHERE (t.deleted_at IS NULL AND t.status <> 'draft' AND ${IN_AUDIENCE})
             OR EXISTS (SELECT 1 FROM test_attempts a WHERE a.test_id = t.id AND a.user_id = u.id)
          LIMIT 500`,
        [userId],
      );
      return rows.map(quizShape);
    },

    async quizFor(userId, quizId, connection = db) {
      const [rows] = await connection.execute(`${FOR_STUDENT} WHERE t.id = ?`, [userId, quizId]);
      return quizShape(rows[0]) ?? null;
    },

    async attemptsOf(userId, quizId = null, connection = db) {
      const [rows] = await connection.execute(
        `SELECT ${ATTEMPT} FROM test_attempts WHERE user_id = ?${quizId ? ' AND test_id = ?' : ''} ORDER BY test_id, attempt_no`,
        quizId ? [userId, quizId] : [userId],
      );
      return rows;
    },

    async openIds(userId) {
      const [rows] = await db.execute('SELECT id FROM test_attempts WHERE user_id = ? AND submitted_at IS NULL', [userId]);
      return rows.map((row) => row.id);
    },

    /** Open attempts whose time ran out before `before`, for one quiz or all of them. */
    async expired(quizId, before) {
      const [rows] = await db.execute(
        `SELECT a.id, a.user_id AS userId FROM test_attempts a JOIN tests t ON t.id = a.test_id
          WHERE a.submitted_at IS NULL${quizId ? ' AND a.test_id = ?' : ''}
            AND (a.started_at < DATE_SUB(?, INTERVAL t.duration_sec SECOND) OR t.closes_at < ?)`,
        [...(quizId ? [quizId] : []), before, before],
      );
      return rows;
    },

    /** Row lock: saves, pings and submits for one attempt happen one after another. */
    async lockAttempt(connection, attemptId) {
      const [rows] = await connection.execute(`SELECT ${ATTEMPT}, paper, state FROM test_attempts WHERE id = ? FOR UPDATE`, [attemptId]);
      return attemptShape(rows[0]) ?? null;
    },

    /** Held while an attempt is created, so the quiz cannot change under it and one student starts once. */
    async lockForStart(connection, quizId, userId) {
      await connection.execute('SELECT id FROM tests WHERE id = ? LOCK IN SHARE MODE', [quizId]);
      await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    },

    async questions(quizId, connection = db) {
      const [rows] = await connection.execute(
        `SELECT id, kind, body, options, answer_idx AS answerIdx, accepted, match_case AS matchCase, explanation
           FROM questions WHERE test_id = ? ORDER BY position, id`,
        [quizId],
      );
      return rows.map((row) => ({ ...row, options: json(row.options), accepted: json(row.accepted), matchCase: Boolean(row.matchCase) }));
    },

    async insert(connection, { quizId, userId, attemptNo, paper, state, camOk, now }) {
      const [result] = await connection.execute(
        'INSERT INTO test_attempts (test_id, user_id, attempt_no, paper, state, cam_ok, started_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [quizId, userId, attemptNo, JSON.stringify(paper), JSON.stringify(state), camOk, now, now],
      );
      return result.insertId;
    },

    /** Autosave, ping and violations all write this one row. */
    async keep(connection, attempt) {
      await connection.execute(
        'UPDATE test_attempts SET state = ?, last_seen_at = ?, violations = ? WHERE id = ? AND submitted_at IS NULL',
        [JSON.stringify(attempt.state), attempt.lastSeenAt, attempt.violations, attempt.id],
      );
    },

    async close(connection, attempt) {
      await connection.execute(
        'UPDATE test_attempts SET state = ?, violations = ?, submitted_at = ?, reason = ?, score = ?, total = ? WHERE id = ? AND submitted_at IS NULL',
        [JSON.stringify(attempt.state), attempt.violations, attempt.submittedAt, attempt.reason, attempt.score, attempt.total, attempt.id],
      );
    },

    /** Marks the best attempt: higher score, then less time, then earlier. */
    async markBest(connection, quizId, userId) {
      const [rows] = await connection.execute(
        `SELECT id FROM test_attempts WHERE test_id = ? AND user_id = ? AND submitted_at IS NOT NULL
          ORDER BY score DESC, TIMESTAMPDIFF(MICROSECOND, started_at, submitted_at), submitted_at LIMIT 1`,
        [quizId, userId],
      );
      if (rows.length) await connection.execute('UPDATE test_attempts SET counted = (id = ?) WHERE test_id = ? AND user_id = ?', [rows[0].id, quizId, userId]);
    },

    async addXp(connection, userId, xp) {
      await connection.execute('INSERT INTO user_xp (user_id, xp) VALUES (?, ?) ON DUPLICATE KEY UPDATE xp = xp + ?', [userId, xp, xp]);
    },

    /** One more finished quiz on that day's square. */
    async active(connection, userId, day) {
      await connection.execute('INSERT INTO activity_days (user_id, day, hits) VALUES (?, ?, 2) ON DUPLICATE KEY UPDATE hits = hits + 1', [userId, day]);
    },

    async event(connection, attemptId, type, at) {
      await connection.execute('INSERT INTO proctor_events (attempt_id, type, created_at) VALUES (?, ?, ?)', [attemptId, type, at]);
    },
  };
}
