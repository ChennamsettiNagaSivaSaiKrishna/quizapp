// SQL for teams, their members, milestones, tasks and comments.
import { likeText, marks } from '../../lib/sql.js';

// Dates come out as text, so no time zone can move a due day.
const TASK = `k.id, k.team_id AS teamId, k.milestone_id AS milestoneId, k.title, k.assignee_id AS assigneeId, k.priority,
  DATE_FORMAT(k.due_on, '%Y-%m-%d') AS due, k.status, k.blocked_reason AS blocked, k.sent_at AS sentAt, k.done_at AS doneAt`;
const LIVE_STUDENT = "u.role = 'student' AND u.deleted_at IS NULL";

export function teamsModel(db) {
  return {
    async find(teamId) {
      const [[row]] = await db.execute(
        `SELECT t.id, t.name, t.project, t.lead_id AS leadId, t.section_id AS sectionId, s.year, s.name AS section
           FROM teams t LEFT JOIN sections s ON s.id = t.section_id WHERE t.id = ?`,
        [teamId],
      );
      return row ?? null;
    },

    async teamOf(userId) {
      const [[row]] = await db.execute('SELECT team_id AS teamId FROM team_members WHERE user_id = ?', [userId]);
      return row?.teamId ?? null;
    },

    async all() {
      const [teams] = await db.query(
        `SELECT t.id, t.name, t.project, t.lead_id AS leadId, u.name AS leadName, t.created_at AS createdAt,
                t.section_id AS sectionId, s.year, s.name AS section
           FROM teams t LEFT JOIN users u ON u.id = t.lead_id AND u.deleted_at IS NULL LEFT JOIN sections s ON s.id = t.section_id
          ORDER BY t.name`,
      );
      return teams;
    },

    /** Every current member of the given teams (or of all of them). */
    async members(teamId = null) {
      const [rows] = await db.execute(
        `SELECT m.team_id AS teamId, u.id, u.reg_id AS regId, u.name, u.year, p.avatar
           FROM team_members m JOIN users u ON u.id = m.user_id LEFT JOIN user_profiles p ON p.user_id = u.id
          WHERE ${LIVE_STUDENT}${teamId ? ' AND m.team_id = ?' : ''}
          ORDER BY u.name, u.id`,
        teamId ? [teamId] : [],
      );
      return rows;
    },

    async studentsWithoutTeam() {
      const [[row]] = await db.query(
        `SELECT COUNT(*) AS n FROM users u WHERE ${LIVE_STUDENT} AND u.active = 1 AND NOT EXISTS (SELECT 1 FROM team_members m WHERE m.user_id = u.id)`,
      );
      return Number(row.n);
    },

    /** For choosing members: active students (of one section, if asked), with the team each is already in. */
    async candidates(search, limit, sectionId = null) {
      const [rows] = await db.execute(
        `SELECT u.id, u.reg_id AS regId, u.name, u.year, u.section_id AS sectionId, m.team_id AS teamId, t.name AS teamName
           FROM users u LEFT JOIN team_members m ON m.user_id = u.id LEFT JOIN teams t ON t.id = m.team_id
          WHERE ${LIVE_STUDENT} AND u.active = 1${sectionId ? ' AND u.section_id = ?' : ''}${search ? ' AND (u.name LIKE ? OR u.reg_id LIKE ?)' : ''}
          ORDER BY (m.team_id IS NOT NULL), u.reg_id
          LIMIT ?`,
        [...(sectionId ? [sectionId] : []), ...(search ? [likeText(search), likeText(search)] : []), String(limit)],
      );
      return rows;
    },

    /** Every section, to name one and to know whether sections are in use at all. */
    async sections() {
      const [rows] = await db.query('SELECT id, year, name FROM sections');
      return rows;
    },

    /** Which of these people are students, and the team each is in. */
    async studentsByIds(connection, ids) {
      if (!ids.length) return [];
      const [rows] = await connection.execute(
        `SELECT u.id, u.reg_id AS regId, u.name, u.active, u.section_id AS sectionId, m.team_id AS teamId, t.name AS teamName
           FROM users u LEFT JOIN team_members m ON m.user_id = u.id LEFT JOIN teams t ON t.id = m.team_id
          WHERE ${LIVE_STUDENT} AND u.id IN (${marks(ids)})`,
        ids,
      );
      return rows;
    },

    async studentsByRegIds(regIds) {
      if (!regIds.length) return [];
      const [rows] = await db.execute(
        `SELECT u.id, u.reg_id AS regId, u.name, u.active, u.section_id AS sectionId, m.team_id AS teamId, t.name AS teamName
           FROM users u LEFT JOIN team_members m ON m.user_id = u.id LEFT JOIN teams t ON t.id = m.team_id
          WHERE ${LIVE_STUDENT} AND u.reg_id IN (${marks(regIds)})`,
        regIds,
      );
      return rows;
    },

    async namesTaken(names) {
      if (!names.length) return [];
      const [rows] = await db.execute(`SELECT name FROM teams WHERE name IN (${marks(names)})`, names);
      return rows.map((row) => row.name);
    },

    async insert(connection, { name, project, leadId, sectionId = null }, userId) {
      const [result] = await connection.execute('INSERT INTO teams (name, project, section_id, lead_id, created_by) VALUES (?, ?, ?, ?, ?)', [name, project, sectionId, leadId, userId]);
      return result.insertId;
    },

    async update(connection, teamId, { name, project, leadId, sectionId = null }) {
      await connection.execute('UPDATE teams SET name = ?, project = ?, section_id = ?, lead_id = ? WHERE id = ?', [name, project, sectionId, leadId, teamId]);
    },

    /** Sets who is in the team. Unfinished work of anyone leaving goes back to "not assigned". */
    async setMembers(connection, teamId, memberIds) {
      await connection.execute(`DELETE FROM team_members WHERE team_id = ? AND user_id NOT IN (${marks(memberIds)})`, [teamId, ...memberIds]);
      await connection.execute(
        `UPDATE team_tasks SET assignee_id = NULL, status = 'todo', blocked_reason = NULL, submit_note = NULL, sent_at = NULL
          WHERE team_id = ? AND status <> 'done' AND assignee_id IS NOT NULL AND assignee_id NOT IN (${marks(memberIds)})`,
        [teamId, ...memberIds],
      );
      // Topics they had not finished are no longer theirs; what they wrote about finished ones stays.
      await connection.execute(
        `DELETE l FROM team_topic_learners l JOIN team_topics t ON t.id = l.topic_id
          WHERE t.team_id = ? AND l.learnt_at IS NULL AND l.user_id NOT IN (${marks(memberIds)})`,
        [teamId, ...memberIds],
      );
      const [kept] = await connection.execute('SELECT user_id AS id FROM team_members WHERE team_id = ?', [teamId]);
      const already = new Set(kept.map((row) => row.id));
      for (const id of memberIds) {
        // A student already in another team makes this fail, which is the point.
        if (!already.has(id)) await connection.execute('INSERT INTO team_members (user_id, team_id) VALUES (?, ?)', [id, teamId]);
      }
    },

    async remove(teamId) {
      const [result] = await db.execute('DELETE FROM teams WHERE id = ?', [teamId]);
      return result.affectedRows > 0;
    },

    /* ---------- Tasks ---------- */
    async tasks(teamId = null) {
      const [rows] = await db.execute(
        `SELECT ${TASK}, u.name AS assigneeName, (SELECT COUNT(*) FROM team_comments c WHERE c.task_id = k.id) AS comments
           FROM team_tasks k LEFT JOIN users u ON u.id = k.assignee_id
          ${teamId ? 'WHERE k.team_id = ?' : ''}
          ORDER BY (k.due_on IS NULL), k.due_on, FIELD(k.priority, 'high', 'normal', 'low'), k.id`,
        teamId ? [teamId] : [],
      );
      return rows.map((row) => ({ ...row, comments: Number(row.comments) }));
    },

    async task(teamId, taskId) {
      const [[row]] = await db.execute(
        `SELECT ${TASK}, k.details, k.submit_note AS submitNote, u.name AS assigneeName, w.name AS createdByName
           FROM team_tasks k LEFT JOIN users u ON u.id = k.assignee_id LEFT JOIN users w ON w.id = k.created_by
          WHERE k.id = ? AND k.team_id = ?`,
        [taskId, teamId],
      );
      return row ?? null;
    },

    async countTasks(teamId) {
      const [[row]] = await db.execute('SELECT COUNT(*) AS n FROM team_tasks WHERE team_id = ?', [teamId]);
      return Number(row.n);
    },

    async insertTask(teamId, task, userId, connection = db) {
      const [result] = await connection.execute(
        'INSERT INTO team_tasks (team_id, milestone_id, title, details, assignee_id, created_by, priority, due_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [teamId, task.milestoneId, task.title, task.details, task.assigneeId, userId, task.priority, task.due],
      );
      return result.insertId;
    },

    /** Giving the task to someone else starts it again. */
    async updateTask(taskId, task, restart) {
      await db.execute(
        `UPDATE team_tasks SET milestone_id = ?, title = ?, details = ?, assignee_id = ?, priority = ?, due_on = ?
           ${restart ? ", status = 'todo', blocked_reason = NULL, submit_note = NULL, sent_at = NULL, done_at = NULL" : ''}
          WHERE id = ?`,
        [task.milestoneId, task.title, task.details, task.assigneeId, task.priority, task.due, taskId],
      );
    },

    async removeTask(taskId) {
      await db.execute('DELETE FROM team_tasks WHERE id = ?', [taskId]);
    },

    /** Moves a task only if it is still where the person saw it. */
    async move(connection, taskId, from, to, { note, now }) {
      const sets = ['status = ?'];
      const values = [to];
      if (to === 'review') {
        sets.push('submit_note = ?', 'sent_at = ?', 'blocked_reason = NULL');
        values.push(note, now);
      }
      if (to === 'done') {
        sets.push('done_at = ?', 'blocked_reason = NULL');
        values.push(now);
      } else sets.push('done_at = NULL');
      if (to === 'todo' || to === 'doing') sets.push('sent_at = NULL');
      const [result] = await connection.execute(`UPDATE team_tasks SET ${sets.join(', ')} WHERE id = ? AND status = ?`, [...values, taskId, from]);
      return result.affectedRows > 0;
    },

    async block(connection, taskId, reason) {
      await connection.execute('UPDATE team_tasks SET blocked_reason = ? WHERE id = ?', [reason, taskId]);
    },

    /* ---------- Comments ---------- */
    async comments(taskId) {
      const [rows] = await db.execute(
        `SELECT c.id, c.kind, c.body, c.created_at AS at, c.user_id AS userId, u.name, u.role
           FROM team_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.task_id = ? ORDER BY c.id`,
        [taskId],
      );
      return rows;
    },

    async countComments(taskId) {
      const [[row]] = await db.execute('SELECT COUNT(*) AS n FROM team_comments WHERE task_id = ?', [taskId]);
      return Number(row.n);
    },

    async comment(connection, taskId, userId, body, kind = 'comment') {
      await connection.execute('INSERT INTO team_comments (task_id, user_id, kind, body) VALUES (?, ?, ?, ?)', [taskId, userId, kind, body]);
    },

    /* ---------- Milestones ---------- */
    async milestones(teamId) {
      const [rows] = await db.execute(
        `SELECT id, title, DATE_FORMAT(due_on, '%Y-%m-%d') AS due FROM team_milestones WHERE team_id = ?
          ORDER BY (due_on IS NULL), due_on, id`,
        [teamId],
      );
      return rows;
    },

    async insertMilestone(teamId, { title, due }) {
      const [result] = await db.execute('INSERT INTO team_milestones (team_id, title, due_on) VALUES (?, ?, ?)', [teamId, title, due]);
      return result.insertId;
    },

    async updateMilestone(teamId, milestoneId, { title, due }) {
      const [result] = await db.execute('UPDATE team_milestones SET title = ?, due_on = ? WHERE id = ? AND team_id = ?', [title, due, milestoneId, teamId]);
      return result.affectedRows > 0;
    },

    async removeMilestone(teamId, milestoneId) {
      const [result] = await db.execute('DELETE FROM team_milestones WHERE id = ? AND team_id = ?', [milestoneId, teamId]);
      return result.affectedRows > 0;
    },
  };
}
