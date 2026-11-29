// What follows from a student changing section: they leave a team that belongs to another section, and a
// team that had no section takes one once all its members share it. Everything that can move a student
// (the Classes screen, editing accounts, restoring them) ends here.
import { marks } from '../../lib/sql.js';

export const sectionLabel = (year, name) => `Year ${year} · Section ${name}`;

/** SQL: true when quiz `t` is not limited to sections, or student `u` is in one it names. */
export const sectionAllows = (t, u) =>
  `(${t}.by_section = 0 OR EXISTS (SELECT 1 FROM test_sections ts WHERE ts.test_id = ${t}.id AND ts.section_id = ${u}.section_id))`;

/** Takes people out of a team the way editing the team would: unfinished work is freed. */
export async function leaveTeam(connection, teamId, userIds) {
  const these = marks(userIds);
  await connection.execute(
    `UPDATE team_tasks SET assignee_id = NULL, status = 'todo', blocked_reason = NULL, submit_note = NULL, sent_at = NULL
      WHERE team_id = ? AND status <> 'done' AND assignee_id IN (${these})`,
    [teamId, ...userIds],
  );
  await connection.execute(
    `DELETE l FROM team_topic_learners l JOIN team_topics t ON t.id = l.topic_id
      WHERE t.team_id = ? AND l.learnt_at IS NULL AND l.user_id IN (${these})`,
    [teamId, ...userIds],
  );
  await connection.execute(`DELETE FROM team_members WHERE team_id = ? AND user_id IN (${these})`, [teamId, ...userIds]);
  await connection.execute(`UPDATE teams SET lead_id = NULL WHERE id = ? AND lead_id IN (${these})`, [teamId, ...userIds]);
}

/** Their teams, with the section each team belongs to. */
export async function teamsOf(connection, userIds) {
  if (!userIds.length) return [];
  const [rows] = await connection.execute(
    `SELECT m.user_id AS userId, u.name, u.year, u.section_id AS sectionId, t.id AS teamId, t.name AS teamName, t.section_id AS teamSectionId
       FROM team_members m JOIN users u ON u.id = m.user_id JOIN teams t ON t.id = m.team_id
      WHERE m.user_id IN (${marks(userIds)})`,
    userIds,
  );
  return rows;
}

/** Call after changing users.section_id, in the same transaction. Returns who left which team. */
export async function settleTeams(connection, userIds) {
  const rows = await teamsOf(connection, userIds);
  const out = rows.filter((row) => row.teamSectionId !== null && row.sectionId !== row.teamSectionId);
  for (const teamId of new Set(out.map((row) => row.teamId))) {
    await leaveTeam(connection, teamId, out.filter((row) => row.teamId === teamId).map((row) => row.userId));
  }
  for (const teamId of new Set(rows.filter((row) => row.teamSectionId === null).map((row) => row.teamId))) {
    const [members] = await connection.execute(
      `SELECT u.section_id AS sectionId FROM team_members m JOIN users u ON u.id = m.user_id
        WHERE m.team_id = ? AND u.deleted_at IS NULL`,
      [teamId],
    );
    const found = new Set(members.map((member) => member.sectionId));
    if (found.size === 1 && !found.has(null)) await connection.execute('UPDATE teams SET section_id = ? WHERE id = ?', [[...found][0], teamId]);
  }
  return out.map((row) => ({ userId: row.userId, name: row.name, team: row.teamName }));
}
