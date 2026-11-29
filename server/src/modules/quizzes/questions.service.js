// Questions of one quiz. Once a student has started, only the wording may change.
import { HttpError } from '../../lib/httpError.js';
import { fromJson, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { fromRow, MAX_QUESTIONS, readQuestion } from './questionRules.js';
import { notFound } from './quizzes.service.js';

const FIELDS = 'id, position, kind, body, options, answer_idx AS answerIdx, accepted, match_case AS matchCase, explanation';
const shape = (row) => ({ ...row, options: fromJson(row.options), accepted: fromJson(row.accepted), matchCase: Boolean(row.matchCase) });
const lockedError = () => new HttpError(409, 'locked', 'Students have started this quiz. You can fix wording, but not add, remove, reorder or change answers.');
const noQuestion = () => new HttpError(404, 'not_found', 'Question not found');

export function questionsService({ db, model }) {
  const columnsOf = (q) => [q.kind, q.body, q.options ? JSON.stringify(q.options) : null, q.answer_idx, q.accepted ? JSON.stringify(q.accepted) : null, q.match_case, q.explanation];

  const insert = (connection, quizId, position, q) =>
    connection.execute(
      'INSERT INTO questions (test_id, position, kind, body, options, answer_idx, accepted, match_case, explanation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [quizId, position, ...columnsOf(q)],
    );

  /** Runs `work` while holding the quiz, with its current facts. */
  const holding = (quizId, work) =>
    withTransaction(db, async (connection) => {
      const row = await model.lock(connection, quizId);
      if (!row || row.deleted_at) throw notFound();
      return work(connection, await model.find(quizId, connection));
    });

  const count = async (connection, quizId) => {
    const [[row]] = await connection.execute('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS last FROM questions WHERE test_id = ?', [quizId]);
    // MariaDB hands a computed number back as text.
    return { n: Number(row.n), last: Number(row.last) };
  };

  const one = async (connection, quizId, questionId) => {
    const [rows] = await connection.execute(`SELECT ${FIELDS} FROM questions WHERE test_id = ? AND id = ?`, [quizId, questionId]);
    if (!rows.length) throw noQuestion();
    return shape(rows[0]);
  };

  /** A published quiz may not drop below what each student is given. */
  const keepEnough = (quiz, left) => {
    if (quiz.status === 'draft') return;
    if (left < Math.max(1, quiz.questionsPerStudent || 0)) {
      throw new HttpError(409, 'published', 'A published quiz needs enough questions. Unpublish it first.');
    }
  };

  return {
    async list(quizId) {
      const quiz = await model.find(quizId);
      if (!quiz || quiz.deletedAt) throw notFound();
      const [rows] = await db.execute(`SELECT ${FIELDS} FROM questions WHERE test_id = ? ORDER BY position, id`, [quizId]);
      return { items: rows.map(shape), locked: quiz.locked };
    },

    add: (quizId, body) =>
      holding(quizId, async (connection, quiz) => {
        if (quiz.locked) throw lockedError();
        const question = readQuestion(body, quiz.questionTypes);
        const { n, last } = await count(connection, quizId);
        if (n >= MAX_QUESTIONS) throw v.bad(`A quiz holds at most ${MAX_QUESTIONS} questions`);
        const [result] = await insert(connection, quizId, last + 1, question);
        return one(connection, quizId, result.insertId);
      }),

    update: (quizId, questionId, body) =>
      holding(quizId, async (connection, quiz) => {
        const before = await one(connection, quizId, questionId);
        const next = readQuestion({ ...before, ...body }, quiz.locked ? [...quiz.questionTypes, before.kind] : quiz.questionTypes);
        if (quiz.locked) {
          const sameAnswers =
            next.kind === before.kind &&
            next.answer_idx === before.answerIdx &&
            (next.options?.length ?? 0) === (before.options?.length ?? 0) &&
            JSON.stringify(next.accepted) === JSON.stringify(before.accepted) &&
            Boolean(next.match_case) === before.matchCase;
          if (!sameAnswers) throw lockedError();
        }
        await connection.execute(
          'UPDATE questions SET kind = ?, body = ?, options = ?, answer_idx = ?, accepted = ?, match_case = ?, explanation = ? WHERE id = ?',
          [...columnsOf(next), questionId],
        );
        return one(connection, quizId, questionId);
      }),

    remove: (quizId, questionId) =>
      holding(quizId, async (connection, quiz) => {
        if (quiz.locked) throw lockedError();
        const before = await one(connection, quizId, questionId);
        keepEnough(quiz, quiz.questionCount - 1);
        await connection.execute('DELETE FROM questions WHERE id = ?', [questionId]);
        await connection.execute('UPDATE questions SET position = position - 1 WHERE test_id = ? AND position > ?', [quizId, before.position]);
      }),

    reorder: (quizId, body) =>
      holding(quizId, async (connection, quiz) => {
        if (quiz.locked) throw lockedError();
        const ids = v.idList(body?.ids, { max: MAX_QUESTIONS });
        const [rows] = await connection.execute('SELECT id FROM questions WHERE test_id = ?', [quizId]);
        const have = new Set(rows.map((row) => row.id));
        if (ids.length !== have.size || !ids.every((id) => have.has(id))) throw v.bad('The list of questions has changed. Reload and try again.');
        for (const [index, id] of ids.entries()) await connection.execute('UPDATE questions SET position = ? WHERE id = ?', [index + 1, id]);
      }),

    /** Rows the faculty member picked from a file. Good ones are added; the rest get a reason. */
    upload: (quizId, body) =>
      holding(quizId, async (connection, quiz) => {
        const rows = body?.rows;
        if (!Array.isArray(rows) || !rows.length) throw v.bad('Select at least one row');
        if (rows.length > MAX_QUESTIONS) throw v.bad(`Upload at most ${MAX_QUESTIONS} questions at a time`);
        const dryRun = body.dryRun === true;
        if (quiz.locked) throw lockedError();

        const skipped = [];
        const good = [];
        rows.forEach((row, index) => {
          const line = Number.isInteger(row?.row) ? row.row : index + 2;
          try {
            good.push({ row: line, question: readQuestion(fromRow(row, quiz.questionTypes), quiz.questionTypes) });
          } catch (error) {
            if (!(error instanceof HttpError)) throw error;
            skipped.push({ row: line, reason: error.message });
          }
        });

        const { n, last } = await count(connection, quizId);
        const room = MAX_QUESTIONS - n;
        for (const item of good.splice(room)) skipped.push({ row: item.row, reason: `A quiz holds at most ${MAX_QUESTIONS} questions` });

        const added = [];
        if (!dryRun) {
          for (const [index, item] of good.entries()) {
            const [result] = await insert(connection, quizId, last + index + 1, item.question);
            added.push({ row: item.row, id: result.insertId });
          }
        }
        skipped.sort((a, b) => a.row - b.row);
        return { ready: good.length, created: added.length, added, skipped };
      }),
  };
}
