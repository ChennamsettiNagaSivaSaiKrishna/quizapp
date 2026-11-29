// Sample sections for the preview, so Classes has something to show.
// Local preview only. Made once, when there are no sections yet, so your own changes stay.

// Section name -> the last three digits of the register numbers in it. 22CS117 and 118 are left without one.
const SECTIONS = [
  { year: 1, name: 'A', students: [] },
  { year: 2, name: 'A', students: ['045', '046', '101', '102', '103', '104', '105', '113', '114'] },
  { year: 2, name: 'B', students: ['106', '107', '108', '109', '110', '111', '112', '115', '116'] },
  { year: 3, name: 'A', students: ['119', '120', '121', '122', '123', '124', '125', '126'] },
];
const TERMS = [[2, 1], [3, 1]]; // year 2 is in semester 3, year 3 in semester 5

export async function classesDemo(db) {
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM sections');
  if (!Number(n)) {
    for (const section of SECTIONS) {
      const [made] = await db.execute('INSERT INTO sections (year, name) VALUES (?, ?)', [section.year, section.name]);
      for (const last of section.students) {
        await db.execute("UPDATE users SET section_id = ? WHERE reg_id = ? AND year = ? AND role = 'student'", [made.insertId, `22CS${last}`, section.year]);
      }
    }
    for (const [year, term] of TERMS) await db.execute('INSERT IGNORE INTO class_years (year, term) VALUES (?, ?)', [year, term]);
  }
  // The sample teams are made afresh on every start: give each the section all its members share.
  const [rows] = await db.query(
    `SELECT t.id, MIN(u.section_id) AS first, COUNT(DISTINCT u.section_id) AS different, SUM(u.section_id IS NULL) AS without
       FROM teams t JOIN team_members m ON m.team_id = t.id JOIN users u ON u.id = m.user_id
      WHERE t.section_id IS NULL GROUP BY t.id`,
  );
  for (const row of rows) {
    if (Number(row.different) === 1 && !Number(row.without)) await db.execute('UPDATE teams SET section_id = ? WHERE id = ?', [row.first, row.id]);
  }
}
