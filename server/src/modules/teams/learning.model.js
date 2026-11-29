// SQL for topics, resources and weekly updates.
import { marks } from '../../lib/sql.js';

const TOPIC = "id, title, details, links, DATE_FORMAT(due_on, '%Y-%m-%d') AS due, created_at AS at";
const RESOURCE = `r.id, r.kind, r.title, r.url, r.file_name AS fileName, r.stored_name AS storedName, r.bytes, r.pinned,
  r.added_by AS addedBy, r.created_at AS at`;

export function learningModel(db) {
  return {
    /* ---------- Topics ---------- */
    async topics(teamId) {
      const [rows] = await db.execute(`SELECT ${TOPIC} FROM team_topics WHERE team_id = ? ORDER BY (due_on IS NULL), due_on, id`, [teamId]);
      return rows;
    },

    /** Everyone picked for the team's topics (or for every team's). */
    async learners(teamId = null) {
      const [rows] = await db.execute(
        `SELECT t.team_id AS teamId, l.topic_id AS topicId, l.user_id AS userId, u.name, l.learnt_at AS learntAt, l.note
           FROM team_topic_learners l JOIN team_topics t ON t.id = l.topic_id JOIN users u ON u.id = l.user_id
          ${teamId ? 'WHERE t.team_id = ?' : ''}
          ORDER BY u.name, u.id`,
        teamId ? [teamId] : [],
      );
      return rows;
    },

    async topic(teamId, topicId) {
      const [[row]] = await db.execute(`SELECT ${TOPIC} FROM team_topics WHERE id = ? AND team_id = ?`, [topicId, teamId]);
      return row ?? null;
    },

    async countTopics(teamId) {
      const [[row]] = await db.execute('SELECT COUNT(*) AS n FROM team_topics WHERE team_id = ?', [teamId]);
      return Number(row.n);
    },

    async insertTopic(connection, teamId, topic, userId) {
      const [result] = await connection.execute(
        'INSERT INTO team_topics (team_id, title, details, links, due_on, created_by) VALUES (?, ?, ?, ?, ?, ?)',
        [teamId, topic.title, topic.details, JSON.stringify(topic.links), topic.due, userId],
      );
      return result.insertId;
    },

    async updateTopic(connection, topicId, topic) {
      await connection.execute('UPDATE team_topics SET title = ?, details = ?, links = ?, due_on = ? WHERE id = ?',
        [topic.title, topic.details, JSON.stringify(topic.links), topic.due, topicId]);
    },

    /** Sets who learns a topic; those who stay keep what they wrote. */
    async setLearners(connection, topicId, userIds) {
      await connection.execute(`DELETE FROM team_topic_learners WHERE topic_id = ? AND user_id NOT IN (${marks(userIds)})`, [topicId, ...userIds]);
      for (const userId of userIds) await connection.execute('INSERT IGNORE INTO team_topic_learners (topic_id, user_id) VALUES (?, ?)', [topicId, userId]);
    },

    async removeTopic(topicId) {
      await db.execute('DELETE FROM team_topics WHERE id = ?', [topicId]);
    },

    /** Which coding problems go with each of the team's topics. */
    async topicProblems(teamId) {
      const [rows] = await db.execute(
        'SELECT tp.topic_id AS topicId, tp.problem_id AS problemId FROM team_topic_problems tp JOIN team_topics t ON t.id = tp.topic_id WHERE t.team_id = ? ORDER BY tp.problem_id',
        [teamId],
      );
      return rows;
    },

    async setTopicProblems(connection, topicId, problemIds) {
      await connection.execute('DELETE FROM team_topic_problems WHERE topic_id = ?', [topicId]);
      for (const problemId of problemIds) await connection.execute('INSERT INTO team_topic_problems (topic_id, problem_id) VALUES (?, ?)', [topicId, problemId]);
    },

    /** False when the person was not picked for this topic. */
    async setLearnt(topicId, userId, at, note) {
      const [[row]] = await db.execute('SELECT 1 AS ok FROM team_topic_learners WHERE topic_id = ? AND user_id = ?', [topicId, userId]);
      if (!row) return false;
      await db.execute('UPDATE team_topic_learners SET learnt_at = ?, note = ? WHERE topic_id = ? AND user_id = ?', [at, note, topicId, userId]);
      return true;
    },

    /* ---------- Resources ---------- */
    async resources(teamId) {
      const [rows] = await db.execute(
        `SELECT ${RESOURCE}, u.name AS addedByName FROM team_resources r LEFT JOIN users u ON u.id = r.added_by
          WHERE r.team_id = ? ORDER BY r.pinned DESC, r.id DESC`,
        [teamId],
      );
      return rows;
    },

    async resource(teamId, resourceId) {
      const [[row]] = await db.execute(`SELECT ${RESOURCE} FROM team_resources r WHERE r.id = ? AND r.team_id = ?`, [resourceId, teamId]);
      return row ?? null;
    },

    /** Locks the team's row, so two uploads cannot both squeeze under the limit. */
    async usage(connection, teamId) {
      await connection.execute('SELECT id FROM teams WHERE id = ? FOR UPDATE', [teamId]);
      const [[row]] = await connection.execute('SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM team_resources WHERE team_id = ? FOR UPDATE', [teamId]);
      return { count: Number(row.n), bytes: Number(row.bytes) };
    },

    async insertResource(connection, teamId, item, userId) {
      const [result] = await connection.execute(
        'INSERT INTO team_resources (team_id, kind, title, url, file_name, stored_name, bytes, added_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [teamId, item.kind, item.title, item.url ?? null, item.fileName ?? null, item.storedName ?? null, item.bytes ?? 0, userId],
      );
      return result.insertId;
    },

    async pin(resourceId, pinned) {
      await db.execute('UPDATE team_resources SET pinned = ? WHERE id = ?', [pinned ? 1 : 0, resourceId]);
    },

    async removeResource(resourceId) {
      await db.execute('DELETE FROM team_resources WHERE id = ?', [resourceId]);
    },

    /** The files a team has on disk, to remove with the team. */
    async storedNames(teamId) {
      const [rows] = await db.execute('SELECT stored_name AS name FROM team_resources WHERE team_id = ? AND stored_name IS NOT NULL', [teamId]);
      return rows.map((row) => row.name);
    },

    /* ---------- Weekly updates ---------- */
    async updates(teamId) {
      const [rows] = await db.execute(
        `SELECT p.id, p.user_id AS userId, u.name, DATE_FORMAT(p.week_start, '%Y-%m-%d') AS week,
                p.done_text AS done, p.next_text AS next, p.blocked, p.posted_at AS at
           FROM team_updates p JOIN users u ON u.id = p.user_id
          WHERE p.team_id = ? ORDER BY p.week_start DESC, p.posted_at DESC, p.id DESC LIMIT 200`,
        [teamId],
      );
      return rows;
    },

    /** When each team, and each person in it, last posted. */
    async lastUpdates() {
      const [rows] = await db.query('SELECT team_id AS teamId, user_id AS userId, MAX(posted_at) AS at FROM team_updates GROUP BY team_id, user_id');
      return rows.map((row) => ({ ...row, at: new Date(row.at instanceof Date ? row.at : `${row.at}Z`.replace(' ', 'T')) }));
    },

    async saveUpdate(teamId, userId, week, { done, next, blocked }, now) {
      await db.execute(
        `INSERT INTO team_updates (team_id, user_id, week_start, done_text, next_text, blocked, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE done_text = ?, next_text = ?, blocked = ?, posted_at = ?`,
        [teamId, userId, week, done, next, blocked, now, done, next, blocked, now],
      );
    },
  };
}
