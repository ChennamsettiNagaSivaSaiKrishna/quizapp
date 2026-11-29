import { fromJson, likeText, marks } from '../../lib/sql.js';
import { sectionAllows } from '../classes/placement.js';

// What students and faculty see as the status, worked out from the clock.
const STATUS = `CASE
    WHEN t.status = 'draft' THEN 'draft'
    WHEN t.status = 'completed' OR (t.closes_at IS NOT NULL AND t.closes_at <= UTC_TIMESTAMP()) THEN 'closed'
    WHEN t.opens_at IS NOT NULL AND t.opens_at > UTC_TIMESTAMP() THEN 'upcoming'
    ELSE 'live' END`;

const COLUMNS = `
  t.id, t.title, t.subject_id AS subjectId, s.name AS subject, ${STATUS} AS status,
  t.duration_sec AS durationSec, t.min_submit_sec AS minSubmitSec, t.opens_at AS opensAt, t.closes_at AS closesAt,
  t.visibility, t.target_year AS targetYear, t.by_section AS bySection, t.max_attempts AS maxAttempts, t.questions_per_student AS questionsPerStudent,
  t.shuffle_questions AS shuffleQuestions, t.shuffle_options AS shuffleOptions, t.allow_report AS allowReport,
  t.show_leaderboard AS showLeaderboard, t.proctored, t.proctor_custom AS proctorCustom, t.question_types AS questionTypes,
  t.created_by AS createdBy, u.name AS createdByName, t.created_at AS createdAt, t.deleted_at AS deletedAt,
  (SELECT COUNT(*) FROM questions q WHERE q.test_id = t.id) AS questionCount,
  (SELECT GROUP_CONCAT(c.name ORDER BY c.name SEPARATOR ', ') FROM test_sections ts JOIN sections c ON c.id = ts.section_id
    WHERE ts.test_id = t.id AND c.year = t.target_year) AS sectionNames,
  (SELECT COUNT(DISTINCT a.user_id) FROM test_attempts a WHERE a.test_id = t.id AND a.submitted_at IS NOT NULL) AS submitted,
  (SELECT COUNT(*) FROM test_attempts a WHERE a.test_id = t.id AND a.submitted_at IS NULL
      AND a.last_seen_at > UTC_TIMESTAMP(3) - INTERVAL 2 MINUTE) AS takingNow,
  (SELECT COUNT(*) FROM test_attempts a WHERE a.test_id = t.id) AS attemptCount,
  CASE t.visibility
    WHEN 'selected' THEN (SELECT COUNT(*) FROM test_audience x JOIN users m ON m.id = x.user_id
                            WHERE x.test_id = t.id AND m.active = 1 AND m.deleted_at IS NULL)
    ELSE (SELECT COUNT(*) FROM users m WHERE m.role = 'student' AND m.active = 1 AND m.deleted_at IS NULL
            AND (t.target_year IS NULL OR m.year = t.target_year) AND ${sectionAllows('t', 'm')})
  END AS audienceCount`;

const FROM = `
  FROM tests t
  LEFT JOIN subjects s ON s.id = t.subject_id
  LEFT JOIN users u ON u.id = t.created_by`;

export const SORTS = {
  recent: 't.created_at DESC, t.id DESC',
  oldest: 't.created_at, t.id',
  closing: "(status <> 'live' OR closesAt IS NULL), closesAt, t.id",
  closed: "(status <> 'closed'), closesAt DESC, t.id DESC",
  az: 't.title, t.id',
  za: 't.title DESC, t.id DESC',
  most: 'submitted DESC, t.id DESC',
  fewest: 'submitted, t.id DESC',
  taking: 'takingNow DESC, t.id DESC',
};

const JSON_COLUMNS = ['question_types', 'proctor_custom'];
const stored = (name, value) => (JSON_COLUMNS.includes(name) && value !== null ? JSON.stringify(value) : value);

const shape = (row) => ({
  ...row,
  proctorCustom: fromJson(row.proctorCustom),
  questionTypes: fromJson(row.questionTypes),
  shuffleQuestions: Boolean(row.shuffleQuestions),
  bySection: Boolean(row.bySection),
  shuffleOptions: Boolean(row.shuffleOptions),
  allowReport: Boolean(row.allowReport),
  showLeaderboard: Boolean(row.showLeaderboard),
  durationMin: row.durationSec / 60,
  minSubmitMin: row.minSubmitSec / 60,
  // Once anyone has started, the question set and answers are fixed.
  locked: row.attemptCount > 0,
});

function where({ deleted, search, subjectId, mine }) {
  const clauses = [deleted ? 't.deleted_at IS NOT NULL' : 't.deleted_at IS NULL'];
  const params = [];
  if (search) {
    clauses.push('t.title LIKE ?');
    params.push(likeText(search));
  }
  if (subjectId) {
    clauses.push('t.subject_id = ?');
    params.push(subjectId);
  }
  if (mine) {
    clauses.push('t.created_by = ?');
    params.push(mine);
  }
  return { sql: `WHERE ${clauses.join(' AND ')}`, params };
}

export function quizzesModel(db) {
  return {
    async list(filters, { status, sort, limit, offset }) {
      const { sql, params } = where(filters);
      const byStatus = status ? ` AND ${STATUS} = ?` : '';
      const withStatus = status ? [...params, status] : params;
      const [rows] = await db.execute(
        `SELECT ${COLUMNS} ${FROM} ${sql}${byStatus} ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`,
        [...withStatus, String(limit), String(offset)],
      );
      const [grouped] = await db.execute(`SELECT ${STATUS} AS status, COUNT(*) AS n FROM tests t ${sql} GROUP BY 1`, params);
      const counts = { all: 0, live: 0, draft: 0, upcoming: 0, closed: 0 };
      for (const row of grouped) {
        counts[row.status] = row.n;
        counts.all += row.n;
      }
      return { items: rows.map(shape), total: status ? counts[status] : counts.all, counts };
    },

    async find(id, connection = db) {
      const [rows] = await connection.execute(`SELECT ${COLUMNS} ${FROM} WHERE t.id = ?`, [id]);
      return rows[0] ? shape(rows[0]) : null;
    },

    /** Row lock so two changes to one quiz happen one after the other. */
    async lock(connection, id) {
      const [rows] = await connection.execute('SELECT id, deleted_at FROM tests WHERE id = ? FOR UPDATE', [id]);
      return rows[0] || null;
    },

    async insert(connection, columns, userId) {
      const names = Object.keys(columns); // from rules.readSettings, never from the request
      const values = names.map((name) => stored(name, columns[name]));
      const [result] = await connection.execute(
        `INSERT INTO tests (${names.join(', ')}, created_by) VALUES (${marks(names)}, ?)`,
        [...values, userId],
      );
      return result.insertId;
    },

    async update(connection, id, columns) {
      const names = Object.keys(columns);
      const values = names.map((name) => stored(name, columns[name]));
      await connection.execute(`UPDATE tests SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`, [...values, id]);
    },

    async audience(id) {
      const [rows] = await db.execute(
        `SELECT u.id, u.reg_id AS regId, u.name, u.year FROM test_audience x JOIN users u ON u.id = x.user_id
          WHERE x.test_id = ? AND u.deleted_at IS NULL ORDER BY u.reg_id`,
        [id],
      );
      return rows;
    },

    async setAudience(connection, id, userIds) {
      await connection.execute('DELETE FROM test_audience WHERE test_id = ?', [id]);
      for (let start = 0; start < userIds.length; start += 500) {
        const chunk = userIds.slice(start, start + 500);
        await connection.execute(`INSERT INTO test_audience (test_id, user_id) VALUES ${chunk.map(() => '(?, ?)').join(', ')}`, chunk.flatMap((userId) => [id, userId]));
      }
    },

    async sectionsOf(id) {
      const [rows] = await db.execute('SELECT section_id AS id FROM test_sections WHERE test_id = ?', [id]);
      return rows.map((row) => row.id);
    },

    /** How many of these are sections of that year. */
    async countSections(ids, year) {
      const [[row]] = await db.execute(`SELECT COUNT(*) AS n FROM sections WHERE year = ? AND id IN (${marks(ids)})`, [year, ...ids]);
      return Number(row.n);
    },

    async setSections(connection, id, sectionIds) {
      await connection.execute('DELETE FROM test_sections WHERE test_id = ?', [id]);
      for (const sectionId of sectionIds) await connection.execute('INSERT INTO test_sections (test_id, section_id) VALUES (?, ?)', [id, sectionId]);
      await connection.execute('UPDATE tests SET by_section = ? WHERE id = ?', [sectionIds.length ? 1 : 0, id]);
    },

    async studentsAmong(userIds) {
      if (!userIds.length) return [];
      const [rows] = await db.execute(`SELECT id FROM users WHERE role = 'student' AND deleted_at IS NULL AND id IN (${marks(userIds)})`, userIds);
      return rows.map((row) => row.id);
    },

    async studentsByRegId(regIds) {
      if (!regIds.length) return [];
      const [rows] = await db.execute(
        `SELECT id, reg_id AS regId, name, year FROM users WHERE role = 'student' AND deleted_at IS NULL AND reg_id IN (${marks(regIds)}) ORDER BY reg_id`,
        regIds,
      );
      return rows;
    },

    async subjectExists(id) {
      const [rows] = await db.execute('SELECT 1 FROM subjects WHERE id = ?', [id]);
      return rows.length > 0;
    },

    async footprint(id) {
      const [[row]] = await db.execute(
        `SELECT (SELECT COUNT(*) FROM questions WHERE test_id = ?) AS questions,
                (SELECT COUNT(*) FROM test_attempts WHERE test_id = ?) AS attempts,
                (SELECT COUNT(*) FROM proctor_captures c JOIN test_attempts a ON a.id = c.attempt_id WHERE a.test_id = ?) AS photos`,
        [id, id, id],
      );
      return row;
    },

    async purge(id) {
      await db.execute('DELETE FROM tests WHERE id = ?', [id]);
    },
  };
}
