// Group by and the address of a review list. The server does the grouping and the pages.

/** [id, label, what each card in a group is counted as]. */
export const GROUPS = [
  ['none', 'No groups'],
  ['problem', 'Problem', 'student'],
  ['student', 'Student', 'problem'],
  ['team', 'Team', 'student'],
  ['topic', 'Topic', 'student'],
];

/** A group's name; students with no team and problems with no topic are grouped together. */
export const groupTitle = (by, group) => group.title ?? (by === 'team' ? 'No team' : by === 'topic' ? 'No topic' : '—');

/** The query for a review list. `fold` is the open group: undefined for the first, null for none. */
export function reviewQuery({ view, late = false, filter = {}, group = 'none', fold, page = 1 }) {
  const query = new URLSearchParams({ view });
  if (late) query.set('late', '1');
  for (const [key, value] of Object.entries(filter)) if (value) query.set(key, value === true ? '1' : value);
  if (group !== 'none') {
    query.set('group', group);
    if (fold !== undefined) query.set('open', fold === null ? 'none' : fold);
  }
  if (page > 1) query.set('page', page);
  return query.toString();
}
