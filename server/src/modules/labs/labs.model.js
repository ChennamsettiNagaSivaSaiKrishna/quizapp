// SQL for labs: the lab, its problems and audience, extra time, and what students sent.
import { marks } from '../../lib/sql.js';

export const LIVE_STUDENT = "u.role = 'student' AND u.deleted_at IS NULL AND u.active = 1";
/** SQL: true when student `u` is in lab `l`'s audience. */
export const IN_LAB = (l, u) => `(${u}.year = ${l}.year AND (NOT EXISTS (SELECT 1 FROM lab_sections ls WHERE ls.lab_id = ${l}.id)
  OR EXISTS (SELECT 1 FROM lab_sections ls WHERE ls.lab_id = ${l}.id AND ls.section_id = ${u}.section_id)))`;
const LAB = 'l.id, l.title, l.year, l.opens_at AS opensAt, l.closes_at AS closesAt, l.extra_ok AS extraOk, l.created_at AS createdAt';
const WORK = `w.id, w.lab_id AS labId, w.problem_id AS problemId, w.user_id AS userId, w.note, w.sent_at AS sentAt, w.status, w.marks,
  w.reason, w.checked_at AS checkedAt`;
const shape = (row) => row && { ...row, extraOk: Boolean(row.extraOk) };

export function labsModel(db) {
  return {
    async list({ year = null } = {}) {
      const [rows] = await db.execute(
        `SELECT ${LAB},
                (SELECT COUNT(*) FROM lab_problems p WHERE p.lab_id = l.id) AS problems,
                (SELECT COALESCE(SUM(p.marks), 0) FROM lab_problems p WHERE p.lab_id = l.id) AS max,
                (SELECT MAX(e.closes_at) FROM lab_extensions e WHERE e.lab_id = l.id) AS lastClose,
                (SELECT COUNT(*) FROM users u WHERE ${LIVE_STUDENT} AND ${IN_LAB('l', 'u')}) AS students,
                (SELECT COUNT(DISTINCT w.user_id) FROM lab_works w WHERE w.lab_id = l.id) AS sentBy,
                (SELECT COUNT(*) FROM lab_works w WHERE w.lab_id = l.id AND w.problem_id IS NOT NULL AND w.status = 'sent') AS toCheck
           FROM labs l ${year ? 'WHERE l.year = ?' : ''}
          ORDER BY l.opens_at DESC, l.id DESC`,
        year ? [year] : [],
      );
      return rows.map((row) => ({ ...shape(row), ...Object.fromEntries(['problems', 'max', 'students', 'sentBy', 'toCheck'].map((k) => [k, Number(row[k])])) }));
    },

    async lab(id) {
      const [[row]] = await db.execute(`SELECT ${LAB} FROM labs l WHERE l.id = ?`, [id]);
      return shape(row) ?? null;
    },

    async problems(labIds) {
      if (!labIds.length) return [];
      const [rows] = await db.execute(
        `SELECT id, lab_id AS labId, position, title, description, marks FROM lab_problems WHERE lab_id IN (${marks(labIds)}) ORDER BY lab_id, position, id`,
        labIds,
      );
      return rows;
    },

    async sections(labIds) {
      if (!labIds.length) return [];
      const [rows] = await db.execute(
        `SELECT ls.lab_id AS labId, s.id, s.year, s.name FROM lab_sections ls JOIN sections s ON s.id = ls.section_id
          WHERE ls.lab_id IN (${marks(labIds)}) ORDER BY s.name`,
        labIds,
      );
      return rows;
    },

    async sectionsOf(ids) {
      if (!ids.length) return [];
      const [rows] = await db.execute(`SELECT id, year, name FROM sections WHERE id IN (${marks(ids)})`, ids);
      return rows;
    },

    /** The lab's students, with their own closing time when they were given more. */
    async students(labId) {
      const [rows] = await db.execute(
        `SELECT u.id, u.reg_id AS regId, u.name, u.section_id AS sectionId, s.name AS section, p.avatar, COALESCE(p.anonymous, 0) AS anonymous, e.closes_at AS ownClose
           FROM labs l JOIN users u ON ${LIVE_STUDENT} AND ${IN_LAB('l', 'u')}
           LEFT JOIN sections s ON s.id = u.section_id
           LEFT JOIN user_profiles p ON p.user_id = u.id
           LEFT JOIN lab_extensions e ON e.lab_id = l.id AND e.user_id = u.id
          WHERE l.id = ? ORDER BY u.reg_id`,
        [labId],
      );
      return rows.map((row) => ({ ...row, anonymous: Boolean(Number(row.anonymous)) }));
    },

    /** The labs a student is in, newest first. */
    async labsFor(user) {
      const [rows] = await db.execute(
        `SELECT ${LAB}, e.closes_at AS ownClose FROM labs l JOIN users u ON u.id = ? AND ${IN_LAB('l', 'u')}
           LEFT JOIN lab_extensions e ON e.lab_id = l.id AND e.user_id = u.id
          ORDER BY l.opens_at DESC, l.id DESC LIMIT 60`,
        [user],
      );
      return rows.map(shape);
    },

    async inLab(labId, userId) {
      const [[row]] = await db.execute(
        `SELECT e.closes_at AS ownClose FROM labs l JOIN users u ON u.id = ? AND ${LIVE_STUDENT} AND ${IN_LAB('l', 'u')}
           LEFT JOIN lab_extensions e ON e.lab_id = l.id AND e.user_id = u.id WHERE l.id = ?`,
        [userId, labId],
      );
      return row ?? null;
    },

    async works({ labIds, userId = null }) {
      if (!labIds.length) return [];
      const [rows] = await db.execute(
        `SELECT ${WORK} FROM lab_works w WHERE w.lab_id IN (${marks(labIds)})${userId ? ' AND w.user_id = ?' : ''} ORDER BY w.sent_at, w.id`,
        userId ? [...labIds, userId] : labIds,
      );
      return rows;
    },

    async work(id) {
      const [[row]] = await db.execute(`SELECT ${WORK} FROM lab_works w WHERE w.id = ?`, [id]);
      return row ?? null;
    },

    async shots(workIds) {
      if (!workIds.length) return [];
      const [rows] = await db.execute(
        `SELECT id, work_id AS workId, stored_name AS storedName, mime, bytes FROM lab_shots WHERE work_id IN (${marks(workIds)}) ORDER BY work_id, position`,
        workIds,
      );
      return rows;
    },

    async shot(id) {
      const [[row]] = await db.execute(
        'SELECT h.id, h.stored_name AS storedName, h.mime, w.user_id AS userId FROM lab_shots h JOIN lab_works w ON w.id = h.work_id WHERE h.id = ?',
        [id],
      );
      return row ?? null;
    },

    async storedBytes(userId) {
      const [[row]] = await db.execute('SELECT COALESCE(SUM(h.bytes), 0) AS n FROM lab_shots h JOIN lab_works w ON w.id = h.work_id WHERE w.user_id = ?', [userId]);
      return Number(row.n);
    },

    async storedNames() {
      const [rows] = await db.query('SELECT stored_name AS name FROM lab_shots');
      return new Set(rows.map((row) => row.name));
    },
  };
}
