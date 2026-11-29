// The integrity report of one quiz as an Excel or PDF file, made in the browser.
import { fileName } from '../../lib/download.js';
import { toPdf } from '../../lib/tables.js';
import { ENDED } from '../results/format.js';
import { duration } from '../student/format.js';
import { when } from '../quizzes/format.js';
import { LEVEL_NAME, LEVELS } from './format.js';

const NOTE = 'Levels only suggest which attempts to look at. A person decides what happened.';
const CAMERA = (value) => (value === null ? '' : value ? 'On' : 'Off');
const nameOf = (report, ext) => fileName(`Integrity report - ${report.quiz.title}`, ext);

const facts = (report) => [
  ['Quiz', report.quiz.title],
  ['Subject', report.quiz.subject || ''],
  ['Proctoring', report.quiz.proctored === 'full' ? 'Full' : report.quiz.proctored === 'warnings' ? 'Warnings only' : 'Off'],
  ['Attempts', String(report.rows.length)],
  ['Levels', LEVELS.map(([id, label]) => `${label} ${report.levels[id]}`).join(', ')],
  ['Made', when(report.generatedAt)],
  ['Note', NOTE],
];

const ended = (row) => (row.submittedAt ? ENDED[row.reason] ?? row.reason : 'In progress');
const taken = (row) => (row.timeSec === null ? '' : duration(row.timeSec));

async function excel(report) {
  const XLSX = await import('xlsx');
  const head = ['Roll no', 'Student', 'Year', 'Attempt', 'Level', 'Points', 'Reasons', 'Warnings', 'Camera', 'Photos',
    'No face', 'More than one face', 'Looked away', 'Phone', 'Left fullscreen', 'Copy or paste', 'Score', 'Out of', '%', 'Time taken', 'How it ended'];
  const body = report.rows.map((row) => [
    row.regId, row.name, row.year ?? '', row.attemptNo, LEVEL_NAME[row.level], row.points, row.reasons.join('; '), row.warnings, CAMERA(row.camera), row.photos,
    row.events.no_face ?? 0, row.events.many_faces ?? 0, row.events.look_away ?? 0, row.events.phone ?? 0, row.events.fullscreen_exit ?? 0, row.events.clipboard ?? 0,
    row.score ?? '', row.total ?? '', row.percent ?? '', taken(row), ended(row),
  ]);
  const book = XLSX.utils.book_new();
  // Every value is stored as text or a number, so nothing is read as a formula.
  const sheet = XLSX.utils.aoa_to_sheet([head, ...body]);
  sheet['!cols'] = [14, 26, 6, 8, 9, 7, 60, 9, 8, 7, 8, 18, 12, 7, 14, 14, 6, 7, 5, 12, 18].map((wch) => ({ wch }));
  sheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: body.length, c: head.length - 1 } }) };
  XLSX.utils.book_append_sheet(book, sheet, 'Attempts');
  const about = XLSX.utils.aoa_to_sheet(facts(report));
  about['!cols'] = [{ wch: 14 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(book, about, 'About');
  XLSX.writeFile(book, nameOf(report, 'xlsx'));
}

const pdf = (report) => toPdf({
  title: `Integrity report: ${report.quiz.title}`,
  facts: facts(report).slice(1),
  tables: [{
    heading: 'Attempts, the ones to look at first',
    head: [['Roll no', 'Student', 'Level', 'Reasons', 'Photos', 'Score', 'Time taken', 'How it ended']],
    body: report.rows.map((row) => [
      row.attemptNo > 1 ? `${row.regId} (attempt ${row.attemptNo})` : row.regId, row.name, LEVEL_NAME[row.level],
      row.reasons.join('; ') || 'Nothing noticed', row.photos, row.submittedAt ? `${row.score} / ${row.total}` : '', taken(row), ended(row),
    ]),
    weights: [12, 18, 8, 36, 7, 8, 10, 12],
  }],
}, nameOf(report, 'pdf'));

export const downloadIntegrity = (report, format) => (format === 'pdf' ? pdf(report) : excel(report));
