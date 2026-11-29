// SQL for XP, activity days, badges and rankings.
import { likeText, marks } from '../../lib/sql.js';

const micros = (table) => `TIMESTAMPDIFF(MICROSECOND, ${table}.started_at, ${table}.submitted_at)`;
const RANKABLE = "u.role = 'student' AND u.active = 1 AND u.deleted_at IS NULL AND x.xp > 0";
const SECTION = 'u.section_id AS sectionId, c.year AS sectionYear, c.name AS section';
const WITH_SECTION = 'LEFT JOIN sections c ON c.id = u.section_id';

/** Narrows a ranking to a year, a section, both or neither. */
function narrowed({ year = null, sectionId = null } = {}) {
  const where = [RANKABLE];
  const params = [];
  if (year) {
    where.push('u.year = ?');
    params.push(year);
  }
  if (sectionId) {
    where.push('u.section_id = ?');
    params.push(sectionId);
  }
  return { where: where.join(' AND '), params };
}

export function rewardsModel(db) {
  return {
    /** Notes that the student was here that day. */
    async visit(userId, day) {
      await db.execute('INSERT IGNORE INTO activity_days (user_id, day) VALUES (?, ?)', [userId, day]);
    },

    async days(userId) {
      const [rows] = await db.execute("SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day, hits FROM activity_days WHERE user_id = ? ORDER BY day", [userId]);
      return rows;
    },

    async xp(userId) {
      const [rows] = await db.execute('SELECT xp FROM user_xp WHERE user_id = ?', [userId]);
      return rows[0]?.xp ?? 0;
    },

    /** 1 + the number of students with more XP, within a year, a section or among everyone. */
    async place(xp, scope = {}) {
      const { where, params } = narrowed(scope);
      const [[row]] = await db.execute(
        `SELECT COUNT(*) AS n FROM user_xp x JOIN users u ON u.id = x.user_id WHERE ${where} AND x.xp > ?`,
        [...params, xp],
      );
      return Number(row.n) + 1;
    },

    /** Submitted attempts, in order within each quiz. */
    async finished(userId) {
      const [rows] = await db.execute(
        `SELECT a.test_id AS quizId, a.score, a.total, a.violations, a.reason, t.proctored
           FROM test_attempts a JOIN tests t ON t.id = a.test_id
          WHERE a.user_id = ? AND a.submitted_at IS NOT NULL
          ORDER BY a.test_id, a.attempt_no`,
        [userId],
      );
      return rows;
    },

    /** How many closed quizzes the student came first in, where enough students took part. */
    async topped(userId, now, takers) {
      const [[row]] = await db.execute(
        `SELECT COUNT(*) AS n
           FROM test_attempts a JOIN tests t ON t.id = a.test_id
          WHERE a.user_id = ? AND a.counted = 1 AND (t.status = 'completed' OR (t.closes_at IS NOT NULL AND t.closes_at <= ?))
            AND (SELECT COUNT(*) FROM test_attempts n WHERE n.test_id = a.test_id AND n.counted = 1) >= ?
            AND NOT EXISTS (
              SELECT 1 FROM test_attempts o
               WHERE o.test_id = a.test_id AND o.counted = 1 AND o.user_id <> a.user_id
                 AND (o.score > a.score OR (o.score = a.score AND (${micros('o')}, o.submitted_at, o.id) < (${micros('a')}, a.submitted_at, a.id))))`,
        [userId, now, takers],
      );
      return Number(row.n);
    },

    async badges(userId) {
      const [rows] = await db.execute('SELECT badge, tier, seen_tier AS seenTier, shown, earned_at AS earnedAt FROM user_badges WHERE user_id = ?', [userId]);
      return rows;
    },

    /** A tier, once earned, never drops. */
    async award(userId, badge, tier, now) {
      await db.execute(
        // earned_at is set first, while `tier` still holds the old value.
        `INSERT INTO user_badges (user_id, badge, tier, earned_at) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE earned_at = IF(? > tier, ?, earned_at), tier = GREATEST(tier, ?)`,
        [userId, badge, tier, now, tier, now, tier],
      );
    },

    async markSeen(userId) {
      await db.execute('UPDATE user_badges SET seen_tier = tier WHERE user_id = ?', [userId]);
    },

    async setShown(connection, userId, badges) {
      await connection.execute('UPDATE user_badges SET shown = 0 WHERE user_id = ?', [userId]);
      if (badges.length) await connection.execute(`UPDATE user_badges SET shown = 1 WHERE user_id = ? AND badge IN (${marks(badges)})`, [userId, ...badges]);
    },

    async shownBadges(userIds) {
      if (!userIds.length) return [];
      const [rows] = await db.execute(`SELECT user_id AS userId, badge, tier FROM user_badges WHERE shown = 1 AND user_id IN (${marks(userIds)})`, userIds);
      return rows;
    },

    /**
     * One page of the XP ranking. Equal XP is an equal place. Ranks are worked out before any search,
     * so a searched student keeps their true place. Anonymous students tied on XP are in no telling order.
     */
    async ranking({ year = null, sectionId = null, search = '', limit, offset }) {
      const { where, params: scope } = narrowed({ year, sectionId });
      const inner = `
        SELECT u.id, u.reg_id AS regId, u.name, u.year, ${SECTION}, x.xp, p.avatar, COALESCE(p.anonymous, 0) AS anonymous,
               RANK() OVER (ORDER BY x.xp DESC) AS place
          FROM user_xp x JOIN users u ON u.id = x.user_id LEFT JOIN user_profiles p ON p.user_id = u.id ${WITH_SECTION}
         WHERE ${where}`;
      const found = search ? 'WHERE r.name LIKE ? OR r.regId LIKE ?' : '';
      const params = [...scope, ...(search ? [likeText(search), likeText(search)] : [])];
      const [rows] = await db.execute(
        `SELECT r.* FROM (${inner}) r ${found}
          ORDER BY r.place, r.anonymous, IF(r.anonymous = 1, CRC32(CONCAT('tie', r.id)), 0), r.name, r.id
          LIMIT ? OFFSET ?`,
        [...params, String(limit), String(offset)],
      );
      const [[count]] = await db.execute(`SELECT COUNT(*) AS n FROM (${inner}) r ${found}`, params);
      return { rows: rows.map((row) => ({ ...row, place: Number(row.place), anonymous: Boolean(Number(row.anonymous)) })), total: Number(count.n) };
    },

    /** The teams of a section, or of a year's sections, with their members' XP added up. */
    async teams(viewerId, { year = null, sectionId = null }) {
      const [rows] = await db.execute(
        `SELECT t.id, t.name, c.year, c.name AS section, COUNT(*) AS members, COALESCE(SUM(x.xp), 0) AS total,
                MAX(CASE WHEN m.user_id = ? THEN 1 ELSE 0 END) AS mine
           FROM teams t JOIN sections c ON c.id = t.section_id
           JOIN team_members m ON m.team_id = t.id
           JOIN users u ON u.id = m.user_id AND u.role = 'student' AND u.active = 1 AND u.deleted_at IS NULL
           LEFT JOIN user_xp x ON x.user_id = u.id
          WHERE ${sectionId ? 't.section_id = ?' : 'c.year = ?'}
          GROUP BY t.id, t.name, c.year, c.name`,
        [viewerId, sectionId ?? year],
      );
      return rows.map((row) => ({ ...row, members: Number(row.members), total: Number(row.total), mine: Boolean(Number(row.mine)) }));
    },

    /** One student's own facts for their row. */
    async person(userId) {
      const [[row]] = await db.execute(
        `SELECT u.id, u.reg_id AS regId, u.name, u.year, ${SECTION}, p.avatar, COALESCE(p.anonymous, 0) AS anonymous
           FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id ${WITH_SECTION} WHERE u.id = ?`,
        [userId],
      );
      return row && { ...row, anonymous: Boolean(Number(row.anonymous)) };
    },

    /** The counted attempt of everyone who finished a quiz, best first: one place each. */
    async quizRanking(quizId) {
      const [rows] = await db.execute(
        `SELECT u.id, u.name, u.reg_id AS regId, u.year, p.avatar, COALESCE(p.anonymous, 0) AS anonymous, a.score, a.total, ${micros('a')} AS micros
           FROM test_attempts a JOIN users u ON u.id = a.user_id LEFT JOIN user_profiles p ON p.user_id = u.id
          WHERE a.test_id = ? AND a.counted = 1 AND u.deleted_at IS NULL
          ORDER BY a.score DESC, micros, a.submitted_at, a.id`,
        [quizId],
      );
      return rows.map((row) => ({ ...row, anonymous: Boolean(Number(row.anonymous)) }));
    },
  };
}
