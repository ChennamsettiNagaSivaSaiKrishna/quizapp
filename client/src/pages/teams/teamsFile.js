// Every team and what each member has done, as a file for faculty.
import { fileName } from '../../lib/download.js';
import { toExcel, toPdf, toWord } from '../../lib/tables.js';

const HEAD = ['Team', 'Project', 'Section', 'Roll no', 'Student', 'Year', 'Role', 'Tasks', 'Done', 'In review', 'Overdue', 'Blocked', 'Topics', 'Learnt', 'Last update'];
const cells = (row) => [
  row.team, row.project, row.section, row.regId, row.name, row.year ?? '', row.lead ? 'Lead' : 'Member', row.total, row.done, row.review, row.overdue, row.blocked,
  row.topics, row.learnt, row.lastUpdate ?? '',
];

export function downloadTeams(rows, format) {
  const name = fileName('Teams', format);
  const body = rows.map(cells);
  if (format === 'xlsx') {
    return toExcel([{ name: 'Teams', rows: [HEAD.map((v) => ({ v, s: 'head' })), ...body], widths: [18, 32, 9, 14, 26, 6, 8, 7, 7, 10, 9, 9, 8, 8, 12], freeze: { rows: 1 } }], name);
  }
  return (format === 'pdf' ? toPdf : toWord)({
    title: 'Teams',
    facts: [['Students in teams', String(rows.length)], ['Made', new Date().toLocaleString('en-IN')]],
    tables: [{ heading: 'By team', head: [HEAD], body, weights: [10, 13, 5, 9, 13, 4, 6, 5, 5, 6, 6, 6, 5, 5, 8] }],
  }, name);
}
