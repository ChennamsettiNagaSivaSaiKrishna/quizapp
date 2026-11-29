// SQL for years, sections and who is in them.
import { likeText, marks } from '../../lib/sql.js';

const LIVE_STUDENT = "u.role = 'student' AND u.deleted_at IS NULL";
const PERSON = `u.id, u.reg_id AS regId, u.name, u.year, u.active, u.section_id AS sectionId, s.name AS section,
  t.id AS teamId, t.name AS teamName, t.lead_id AS leadId, t.section_id AS teamSectionId`;
const WITH_TEAM = `FROM users u
  LEFT JOIN sections s ON s.id = u.section_id
  LEFT JOIN team_members m ON m.user_id = u.id
  LEFT JOIN teams t ON t.id = m.team_id`;

export function classesModel(db) {
  return {
    /** Every section, with how many students and teams it has. */
    async sections() {
      const [rows] = await db.query(
        `SELECT s.id, s.year, s.name,
                (SELECT COUNT(*) FROM users u WHERE u.section_id = s.id AND ${LIVE_STUDENT}) AS students,
                (SELECT COUNT(*) FROM teams t WHERE t.section_id = s.id) AS teams
           FROM sections s ORDER BY s.year, s.name`,
      );
      return rows.map((row) => ({ ...row, students: Number(row.students), teams: Number(row.teams) }));
    },

    async section(id, connection = db) {
      const [[row]] = await connection.execute('SELECT id, year, name FROM sections WHERE id = ?', [id]);
      return row ?? null;
    },

    /** year -> students of that year who are in no section. */
    async unplaced() {
      const [rows] = await db.query(
        `SELECT u.year, COUNT(*) AS n FROM users u WHERE ${LIVE_STUDENT} AND u.active = 1 AND u.section_id IS NULL AND u.year IS NOT NULL GROUP BY u.year`,
      );
      return new Map(rows.map((row) => [row.year, Number(row.n)]));
    },

    /** year -> how many students it has: those switched on, and any still in a section. */
    async yearCounts() {
      const [rows] = await db.query(`SELECT u.year, COUNT(*) AS n FROM users u WHERE ${LIVE_STUDENT} AND (u.active = 1 OR u.section_id IS NOT NULL) AND u.year IS NOT NULL GROUP BY u.year`);
      return new Map(rows.map((row) => [row.year, Number(row.n)]));
    },

    /** year -> the half now running, for years that run in semesters. */
    async terms() {
      const [rows] = await db.query('SELECT year, term FROM class_years WHERE term IS NOT NULL');
      return new Map(rows.map((row) => [row.year, row.term]));
    },

    async setTerm(year, term) {
      await db.execute('INSERT INTO class_years (year, term) VALUES (?, ?) ON DUPLICATE KEY UPDATE term = ?', [year, term, term]);
    },

    async add(year, name) {
      const [result] = await db.execute('INSERT INTO sections (year, name) VALUES (?, ?)', [year, name]);
      return result.insertId;
    },

    async rename(id, name) {
      await db.execute('UPDATE sections SET name = ? WHERE id = ?', [name, id]);
    },

    /** Removes the section only while nothing is in it, so a student added a moment ago keeps theirs. */
    async removeEmpty(id) {
      const [result] = await db.execute(
        `DELETE FROM sections WHERE id = ?
            AND NOT EXISTS (SELECT 1 FROM users u WHERE u.section_id = ? AND u.deleted_at IS NULL)
            AND NOT EXISTS (SELECT 1 FROM teams t WHERE t.section_id = ?)`,
        [id, id, id],
      );
      return result.affectedRows > 0;
    },

    async students(sectionId) {
      const [rows] = await db.execute(`SELECT ${PERSON} ${WITH_TEAM} WHERE ${LIVE_STUDENT} AND u.section_id = ? ORDER BY u.name, u.id`, [sectionId]);
      return rows;
    },

    /** Who could be added: students of that year, or of no year, who are not already in the section. */
    async candidates(section, search, limit) {
      const like = search ? likeText(search) : null;
      const [rows] = await db.execute(
        `SELECT ${PERSON} ${WITH_TEAM}
          WHERE ${LIVE_STUDENT} AND u.active = 1 AND (u.year = ? OR u.year IS NULL) AND (u.section_id IS NULL OR u.section_id <> ?)
            ${like ? 'AND (u.name LIKE ? OR u.reg_id LIKE ?)' : ''}
          ORDER BY (u.section_id IS NOT NULL), u.reg_id LIMIT ?`,
        [section.year, section.id, ...(like ? [like, like] : []), String(limit)],
      );
      return rows;
    },

    async peopleByIds(ids) {
      if (!ids.length) return [];
      const [rows] = await db.execute(`SELECT ${PERSON} ${WITH_TEAM} WHERE ${LIVE_STUDENT} AND u.id IN (${marks(ids)})`, ids);
      return rows;
    },

    async peopleByRegIds(regIds) {
      if (!regIds.length) return [];
      const [rows] = await db.execute(`SELECT ${PERSON} ${WITH_TEAM} WHERE ${LIVE_STUDENT} AND u.reg_id IN (${marks(regIds)})`, regIds);
      return rows;
    },

    async place(connection, ids, section) {
      await connection.execute(`UPDATE users SET section_id = ?, year = ? WHERE role = 'student' AND id IN (${marks(ids)})`, [section.id, section.year, ...ids]);
    },

    async unplace(connection, id) {
      await connection.execute('UPDATE users SET section_id = NULL WHERE id = ?', [id]);
    },

    /* ---------- The end of a year ---------- */
    // These run inside one transaction. Locking the sections makes two moves wait for each other.

    async lockSections(connection) {
      const [rows] = await connection.query('SELECT id, year, name FROM sections ORDER BY year, name FOR UPDATE');
      return rows;
    },

    /** Everyone a move would touch or be blocked by: whoever is in a section, and anyone else still switched on. */
    async enrolled(connection) {
      const [rows] = await connection.query(
        `SELECT u.id, u.year, u.section_id AS sectionId, u.active, u.deleted_at AS deletedAt FROM users u
          WHERE u.role = 'student' AND (u.section_id IS NOT NULL OR (u.active = 1 AND u.deleted_at IS NULL)) FOR UPDATE`,
      );
      return rows;
    },

    async teamSections(connection) {
      const [rows] = await connection.query('SELECT section_id AS sectionId FROM teams WHERE section_id IS NOT NULL FOR UPDATE');
      return rows.map((row) => row.sectionId);
    },

    async removeSections(connection, ids) {
      if (ids.length) await connection.execute(`DELETE FROM sections WHERE id IN (${marks(ids)})`, ids);
    },

    async raiseSections(connection, ids, year) {
      if (ids.length) await connection.execute(`UPDATE sections SET year = ? WHERE id IN (${marks(ids)})`, [year, ...ids]);
    },

    async raiseStudents(connection, ids, year) {
      if (ids.length) await connection.execute(`UPDATE users SET year = ? WHERE id IN (${marks(ids)})`, [year, ...ids]);
    },

    async switchOff(connection, ids) {
      if (!ids.length) return;
      await connection.execute(`UPDATE users SET active = 0 WHERE id IN (${marks(ids)})`, ids);
      // Ends their sessions, as switching an account off by hand does.
      await connection.execute(
        `INSERT INTO user_revocations (user_id, token_version, revoked_at)
           SELECT id, 1, UTC_TIMESTAMP() FROM users WHERE id IN (${marks(ids)})
         ON DUPLICATE KEY UPDATE token_version = token_version + 1, revoked_at = UTC_TIMESTAMP()`,
        ids,
      );
    },

    /** A year run in semesters starts again at its first. */
    async restartTerms(connection, years) {
      await connection.execute(`UPDATE class_years SET term = 1 WHERE term IS NOT NULL AND year IN (${marks(years)})`, years);
    },

    /** The section's teams with how far their tasks have got. */
    async teams(sectionId) {
      const [rows] = await db.execute(
        `SELECT t.id, t.name, t.project, captain.name AS leadName,
                (SELECT COUNT(*) FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = t.id AND ${LIVE_STUDENT}) AS members,
                (SELECT COUNT(*) FROM team_tasks k WHERE k.team_id = t.id) AS total,
                (SELECT COUNT(*) FROM team_tasks k WHERE k.team_id = t.id AND k.status = 'done') AS done
           FROM teams t LEFT JOIN users captain ON captain.id = t.lead_id AND captain.deleted_at IS NULL
          WHERE t.section_id = ? ORDER BY t.name`,
        [sectionId],
      );
      return rows.map((row) => ({ ...row, members: Number(row.members), total: Number(row.total), done: Number(row.done) }));
    },
  };
}
