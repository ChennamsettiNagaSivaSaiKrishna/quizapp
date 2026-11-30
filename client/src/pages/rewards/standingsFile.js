// The XP ranking as a file, for faculty.
import { fileName } from '../../lib/download.js';
import { toExcel, toPdf, toWord } from '../../lib/tables.js';
import { badgeText } from './badges.jsx';

const HEAD = ['Rank', 'Roll no', 'Student', 'Year', 'Section', 'Level', 'XP', 'Problems solved', 'Badges shown', 'Anonymous to students'];

const cells = (row) => [row.rank, row.regId, row.name, row.year ?? '', row.section ?? '', row.level, row.xp, row.solved ?? 0, row.badges.map(badgeText).join('; '), row.anonymous ? 'Yes' : ''];

export function downloadStandings(rows, { year, section, search }, format) {
  const name = fileName('Leaderboard', format);
  const body = rows.map(cells);
  if (format === 'xlsx') {
    return toExcel([{ name: 'Leaderboard', rows: [HEAD.map((v) => ({ v, s: 'head' })), ...body], widths: [8, 14, 26, 6, 9, 7, 8, 10, 44, 22], freeze: { rows: 1 } }], name);
  }
  return (format === 'pdf' ? toPdf : toWord)({
    title: 'Leaderboard',
    facts: [
      ...(year || !section ? [['Year', year ? String(year) : 'Every year']] : []),
      ...(section ? [['Section', section]] : []),
      ...(search ? [['Search', search]] : []),
      ['Students', String(rows.length)],
      ['Made', new Date().toLocaleString('en-IN')],
    ],
    tables: [{ heading: 'By points', head: [HEAD], body, weights: [6, 11, 20, 5, 7, 6, 7, 8, 24, 11] }],
  }, name);
}
