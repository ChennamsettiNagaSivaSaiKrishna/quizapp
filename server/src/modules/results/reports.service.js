// Reports across several quizzes: per quiz, per student and the hardest questions.
import * as v from '../../lib/validate.js';
import { isCorrect } from '../attempts/grade.js';
import { time } from '../quizzes/rules.js';
import { percentOf } from './results.service.js';

export const MAX_REPORT_QUIZZES = 50;
export const DEFAULT_PASS = 40;
const HARDEST = 10;

const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);

export function reportsService({ model, quizzes, results, exams }) {
  /** Published quizzes, newest first. */
  async function published() {
    const all = await quizzes.list({ deleted: false, search: '', subjectId: null, mine: null }, { status: null, sort: 'recent', limit: 300, offset: 0 });
    return all.items.filter((quiz) => quiz.status !== 'draft');
  }

  return {
    async options() {
      return { items: (await published()).map(({ id, title, subject, status }) => ({ id, title, subject, status })), pass: DEFAULT_PASS };
    },

    async build(query) {
      const listed = String(query.quizIds ?? '').split(',').filter(Boolean);
      if (!listed.length) throw v.bad('Choose at least one quiz');
      if (listed.length > MAX_REPORT_QUIZZES) throw v.bad(`Choose at most ${MAX_REPORT_QUIZZES} quizzes at a time`);
      const ids = v.idList(listed);
      const year = v.year(query.year);
      const sectionId = v.optionalId(query.section, 'Section');
      const from = time(query.from, 'From');
      const to = time(query.to, 'To');
      if (from && to && to < from) throw v.bad('The end date is before the start date');
      const pass = query.pass === undefined || query.pass === '' ? DEFAULT_PASS : Number(query.pass);
      if (!Number.isInteger(pass) || pass < 1 || pass > 100) throw v.bad('The pass mark must be from 1 to 100');

      await exams.settleExpired();
      const chosen = (await published()).filter((quiz) => ids.includes(quiz.id));
      if (chosen.length !== ids.length) throw v.bad('Choose published quizzes');

      const [questions, papers] = await Promise.all([model.questions(ids), model.countedPapers(ids)]);
      const paperOf = new Map(papers.map((item) => [`${item.quizId}:${item.userId}`, item]));
      const students = new Map();
      const perQuiz = [];
      const perQuestion = [];

      // Oldest first, so the student table reads in the order the quizzes happened.
      for (const quiz of chosen.toReversed()) {
        const people = (await results.roster(quiz))
          .filter((person) => (!year || person.year === year) && (!sectionId || person.sectionId === sectionId));
        const scores = [];
        const counted = [];
        for (const person of people) {
          const attempt = person.counted;
          const inRange = attempt && (!from || attempt.submittedAt >= from) && (!to || attempt.submittedAt <= to);
          if (!inRange && !person.inAudience) continue;
          const entry = students.get(person.id) ?? { regId: person.regId, name: person.name, year: person.year, section: person.section ?? null, scores: {} };
          students.set(person.id, entry);
          entry.scores[quiz.id] = inRange ? percentOf(attempt.score, attempt.total) : null;
          if (inRange) {
            scores.push(entry.scores[quiz.id]);
            counted.push(paperOf.get(`${quiz.id}:${person.id}`));
          }
        }
        perQuiz.push({
          id: quiz.id,
          title: quiz.title,
          subject: quiz.subject,
          eligible: people.filter((person) => person.inAudience).length,
          attempted: scores.length,
          average: mean(scores),
          highest: scores.length ? Math.max(...scores) : null,
          passed: scores.filter((score) => score >= pass).length,
          passPercent: scores.length ? Math.round((scores.filter((score) => score >= pass).length / scores.length) * 100) : null,
        });

        questions.filter((question) => question.quizId === quiz.id).forEach((question, index) => {
          const asked = counted.filter((item) => item?.paper.some((entry) => entry.q === question.id));
          if (!asked.length) return;
          const correct = asked.filter((item) => isCorrect(question, item.state.answers[question.id])).length;
          perQuestion.push({ quizId: quiz.id, quiz: quiz.title, number: index + 1, question: question.body, asked: asked.length, correct, correctPercent: Math.round((correct / asked.length) * 100) });
        });
      }

      const rows = [...students.values()].map((student) => {
        const taken = Object.values(student.scores).filter((score) => score !== null);
        return { ...student, attempted: taken.length, average: mean(taken), passed: taken.filter((score) => score >= pass).length };
      });
      rows.sort((a, b) => a.regId.localeCompare(b.regId));
      perQuestion.sort((a, b) => a.correctPercent - b.correctPercent || b.asked - a.asked || a.quizId - b.quizId || a.number - b.number);

      return { pass, year, sectionId, from, to, quizzes: perQuiz, students: rows, hardest: perQuestion.slice(0, HARDEST), generatedAt: new Date() };
    },
  };
}
