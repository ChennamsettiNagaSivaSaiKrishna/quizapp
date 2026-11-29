// The results of one quiz as a file: one row per student with every answer,
// the answer key under the headings, then the students who did not attempt.
import { fileName } from '../../lib/download.js';
import { toExcel, toPdf, toWord } from '../../lib/tables.js';
import { duration } from '../student/format.js';
import { chunks, ENDED } from './format.js';

const SUMMARY = ['Score', '%', 'Attempted', 'Skipped', 'Time taken', 'Warnings', 'Attempts', 'How it ended'];
const SUMMARY_WEIGHTS = [6, 5, 9, 8, 11, 9, 9, 15];
const summaryOf = (row) => [row.score, row.percent, row.attempted, row.skipped, duration(row.timeSec), row.warnings, row.used, ENDED[row.reason] ?? row.reason];

// A blank cell with no colour means the student was not given that question.
const answerCell = ({ state, text }) => (state === 'absent' ? '' : { v: text, s: state });
const blanks = (count) => Array(count).fill('');
const absentText = (person) => (person.left ? 'Started, left' : '');

function excel(data, name) {
  const { questions, rows, notAttempted } = data;
  const head = ['Roll no', 'Student', ...questions.map((q) => `Q${q.number}`), ...SUMMARY].map((v) => ({ v, s: 'head' }));
  const key = ['Answer key', '', ...questions.map((q) => q.key), ...blanks(SUMMARY.length)].map((v) => ({ v, s: 'key' }));
  const body = rows.map((row) => [row.regId, row.name, ...row.answers.map(answerCell), ...summaryOf(row)]);
  const missing = notAttempted.length
    ? [
      [{ v: 'Did not attempt', s: 'section' }, ...head.slice(1).map(() => ({ v: '', s: 'section' }))],
      ...notAttempted.map((person) => [person.regId, person.name, ...blanks(questions.length), '', '', '', '', '', '', person.used, absentText(person)]),
    ]
    : [];
  const qWidths = questions.map((q) => Math.min(28, Math.max(6, String(q.key).length + 2)));
  return toExcel([{
    name: 'Results',
    rows: [head, key, ...body, ...missing],
    widths: [14, 26, ...qWidths, 8, 6, 11, 9, 15, 10, 10, 18],
    freeze: { rows: 2, cols: 2 },
  }], name);
}

function printable(data) {
  const { quiz, questions, rows, notAttempted } = data;
  const who = (row) => [row.regId, row.name];
  const answersTable = (group, offset, withSummary) => ({
    heading: group.length ? `Answers, Q${group[0].number} to Q${group.at(-1).number}` : 'Scores',
    head: [
      ['Roll no', 'Student', ...group.map((q) => `Q${q.number}`), ...(withSummary ? SUMMARY : [])],
      ['Answer key', '', ...group.map((q) => q.key), ...(withSummary ? blanks(SUMMARY.length) : [])].map((v) => ({ v, s: 'key' })),
    ],
    body: rows.map((row) => [...who(row), ...row.answers.slice(offset, offset + group.length).map(answerCell), ...(withSummary ? summaryOf(row) : [])]),
    weights: [11, 18, ...group.map(() => 6), ...(withSummary ? SUMMARY_WEIGHTS : [])],
  });

  // A short quiz fits on one table. A long one gets the scores first, then the answers in blocks.
  const tables = questions.length <= 8
    ? [{ ...answersTable(questions, 0, true), heading: 'Results' }]
    : [
      { heading: 'Scores', head: [['Roll no', 'Student', ...SUMMARY]], body: rows.map((row) => [...who(row), ...summaryOf(row)]), weights: [11, 20, ...SUMMARY_WEIGHTS] },
      ...chunks(questions, 15).map((group, i) => answersTable(group, i * 15, false)),
    ];
  if (notAttempted.length) {
    tables.push({
      heading: `Did not attempt (${notAttempted.length})`,
      head: [['Roll no', 'Student', 'Attempts', 'Note']],
      body: notAttempted.map((person) => [person.regId, person.name, person.used, absentText(person)]),
      weights: [11, 20, 9, 20],
    });
  }
  return {
    title: `Results - ${quiz.title}`,
    facts: [
      ['Subject', quiz.subject || ''],
      ['Submitted', String(rows.length)],
      ['Made', new Date(data.generatedAt).toLocaleString('en-IN')],
      ['Colours', 'Green right, red wrong, grey skipped'],
    ],
    tables,
  };
}

export function downloadResults(data, format) {
  const name = fileName(`${data.quiz.title} - results`, format);
  if (format === 'xlsx') return excel(data, name);
  return (format === 'pdf' ? toPdf : toWord)(printable(data), name);
}
