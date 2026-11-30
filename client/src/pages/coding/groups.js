// Group by, for the review lists: [id, label, (row) => [group key, title, what each row is counted as]].
export const GROUPS = [
  ['none', 'No groups'],
  ['problem', 'Problem', (row) => [`p${row.problemId}`, row.title, 'student']],
  ['student', 'Student', (row) => [`u${row.userId}`, `${row.name} · ${row.regId}`, 'problem']],
  ['team', 'Team', (row) => [`t${row.team ?? ''}`, row.team ?? 'No team', 'student']],
  ['topic', 'Topic', (row) => [`c${row.topicId ?? 0}`, row.topic ?? 'No topic', 'student']],
];

/** The rows in groups, each group in the order its first row came; null for no groups. */
export function groupRows(rows, by) {
  const read = GROUPS.find(([id]) => id === by)?.[2];
  if (!read) return null;
  const groups = new Map();
  for (const row of rows) {
    const [key, title, word] = read(row);
    if (!groups.has(key)) groups.set(key, { key, title, word, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()];
}
