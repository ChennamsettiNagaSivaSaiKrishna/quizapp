// A report across several quizzes as a file: by quiz, by student and the hardest questions.
import { fileName } from '../../lib/download.js';
import { toExcel, toPdf, toWord } from '../../lib/tables.js';
import { chunks } from './format.js';

const day = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const or = (value) => value ?? '';

const QUIZ_HEAD = ['Quiz', 'Subject', 'Eligible', 'Attempted', 'Average %', 'Highest %', 'Passed', 'Passed %'];
const quizRow = (q) => [q.title, q.subject || '', q.eligible, q.attempted, or(q.average), or(q.highest), q.passed, or(q.passPercent)];
const HARD_HEAD = ['Quiz', 'Q', 'Question', 'Asked', 'Right', 'Right %'];
const hardRow = (h) => [h.quiz, h.number, h.question, h.asked, h.correct, h.correctPercent];
const TOTALS = ['Attempted', 'Average %', 'Passed'];
const totalsOf = (s) => [s.attempted, or(s.average), s.passed];
const scoresOf = (student, quizzes) => quizzes.map((quiz) => or(student.scores[quiz.id]));

function facts(report) {
  return [
    ['Pass mark', `${report.pass}%`],
    ['Year', report.year ? String(report.year) : 'All years'],
    ['Section', report.sectionText || 'All sections'],
    ['From', report.from ? day(report.from) : 'Any date'],
    ['To', report.to ? day(report.to) : 'Any date'],
  ];
}

const headed = (row) => row.map((v) => ({ v, s: 'head' }));

function excel(report, name) {
  const { quizzes, students, hardest } = report;
  return toExcel([
    { name: 'By quiz', rows: [headed(QUIZ_HEAD), ...quizzes.map(quizRow), [], ...facts(report)], widths: [36, 22, 10, 11, 11, 11, 9, 10], freeze: { rows: 1, cols: 1 } },
    {
      name: 'By student',
      rows: [headed(['Roll no', 'Student', 'Year', 'Section', ...quizzes.map((q) => q.title), ...TOTALS]), ...students.map((s) => [s.regId, s.name, or(s.year), or(s.section), ...scoresOf(s, quizzes), ...totalsOf(s)])],
      widths: [14, 26, 6, 9, ...quizzes.map(() => 18), 11, 11, 9],
      freeze: { rows: 1, cols: 2 },
    },
    { name: 'Hardest questions', rows: [headed(HARD_HEAD), ...hardest.map(hardRow)], widths: [36, 5, 70, 8, 8, 9], freeze: { rows: 1, cols: 0 } },
  ], name);
}

function printable(report) {
  const { quizzes, students, hardest } = report;
  const scoreTable = (group, withTotals) => ({
    heading: withTotals && !group.length ? 'By student' : 'By student: score %',
    head: [['Roll no', 'Student', ...group.map((q) => q.title), ...(withTotals ? TOTALS : [])]],
    body: students.map((s) => [s.regId, s.name, ...scoresOf(s, group), ...(withTotals ? totalsOf(s) : [])]),
    weights: [11, 18, ...group.map(() => 11), ...(withTotals ? [9, 9, 8] : [])],
  });
  return {
    title: 'Quiz report',
    facts: facts(report),
    tables: [
      { heading: 'By quiz', head: [QUIZ_HEAD], body: quizzes.map(quizRow), weights: [28, 18, 9, 10, 10, 10, 8, 9] },
      ...(quizzes.length <= 6 ? [scoreTable(quizzes, true)] : [scoreTable([], true), ...chunks(quizzes, 8).map((group) => scoreTable(group, false))]),
      { heading: 'Hardest questions', head: [HARD_HEAD], body: hardest.map(hardRow), weights: [20, 4, 50, 7, 7, 8] },
    ],
  };
}

export function downloadReport(report, format) {
  const name = fileName(`Quiz report ${new Date(report.generatedAt).toISOString().slice(0, 10)}`, format);
  if (format === 'xlsx') return excel(report, name);
  return (format === 'pdf' ? toPdf : toWord)(printable(report), name);
}
