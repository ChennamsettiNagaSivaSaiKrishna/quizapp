// Sample answers for the preview, so the Dashboard, rankings and reports have something to show.
// Local preview only. Touches just the sample quizzes named here.
const QUIZZES = [
  // title, hours until it closes, how many submitted, how many are taking it, how many opened it and left
  { title: 'Unit 3 test: trees and heaps', status: 'live', closesIn: 5, submitted: 11, taking: 3, left: 1 },
  { title: 'Unit 1: arrays and strings', status: 'completed', closesIn: -48, submitted: 17, taking: 0, left: 0 },
];
const MINUTE = 60_000;
const ago = (minutes) => new Date(Date.now() - minutes * MINUTE);

/** A believable spread of right, wrong and blank answers that is the same on every run. */
function answersFor(questions, person) {
  const skill = 4 + ((person * 5) % 7); // 4..10 out of 10
  const answers = {};
  let score = 0;
  questions.forEach((question, index) => {
    const roll = (person * 7 + index * 13 + 3) % 11;
    if (roll === 10) return;
    const right = roll < skill;
    if (right) score += 1;
    if (question.kind === 'typed') answers[question.id] = right ? '0' : '1';
    else if (question.kind === 'tf') answers[question.id] = right ? question.answer_idx : 1 - question.answer_idx;
    else answers[question.id] = right ? question.answer_idx : (question.answer_idx + 1 + (index % 3)) % 4;
  });
  return { answers, score };
}

const stateOf = (answers) => JSON.stringify({ answers, flags: [], visited: [], at: 0, rev: 1, srv: {} });

async function fill(db, quiz, setup) {
  const [questions] = await db.execute('SELECT id, kind, answer_idx FROM questions WHERE test_id = ? ORDER BY position', [quiz.id]);
  const paper = JSON.stringify(questions.map((q) => ({ q: q.id, k: q.kind, o: q.kind === 'typed' ? null : q.kind === 'tf' ? [0, 1] : [0, 1, 2, 3] })));
  // The two demo students are left out, so they can still take the open quiz themselves.
  const [students] = await db.execute(
    `SELECT id FROM users WHERE role = 'student' AND active = 1 AND deleted_at IS NULL AND reg_id NOT IN ('22CS045', '22CS046')
       AND (? IS NULL OR year = ?) ORDER BY reg_id`,
    [quiz.target_year, quiz.target_year],
  );
  await db.execute('DELETE FROM test_attempts WHERE test_id = ?', [quiz.id]);

  const total = setup.submitted + setup.taking + setup.left;
  for (const [i, student] of students.slice(0, total).entries()) {
    const { answers, score } = answersFor(questions, i);
    if (i < setup.submitted) {
      const finished = ago((setup.closesIn < 0 ? -setup.closesIn * 60 : 0) + 20 + i * 3);
      const warned = i === setup.submitted - 1;
      await db.execute(
        `INSERT INTO test_attempts (test_id, user_id, attempt_no, paper, state, started_at, last_seen_at, submitted_at, reason, violations, score, total, counted)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [quiz.id, student.id, paper, stateOf(answers), new Date(finished - (9 + ((i * 7) % 17)) * MINUTE - i * 1000), finished, finished,
          warned ? 'violations' : 'submitted', warned ? 3 : i % 6 === 3 ? 1 : 0, score, questions.length],
      );
    } else {
      // Part-way through: a few answered.
      const some = Object.fromEntries(Object.entries(answers).slice(0, 1 + (i % 4)));
      const gone = i >= setup.submitted + setup.taking;
      await db.execute(
        'INSERT INTO test_attempts (test_id, user_id, attempt_no, paper, state, started_at, last_seen_at, violations) VALUES (?, ?, 1, ?, ?, ?, ?, ?)',
        [quiz.id, student.id, paper, stateOf(some), ago(gone ? 12 : 8), ago(gone ? 10 : 0), i % 3 === 0 ? 1 : 0],
      );
    }
  }
}

/** Keeps the sample "taking now" students looking present; without this they would drop off after two minutes. */
async function keepAlive(db, ids) {
  for (const id of ids) {
    await db.execute(
      // One table, so MySQL sets these left to right: started_at still reads the old last_seen_at.
      `UPDATE test_attempts
          SET started_at = IF(last_seen_at > ?, ?, ?), last_seen_at = IF(last_seen_at > ?, ?, ?)
        WHERE test_id = ? AND submitted_at IS NULL
          AND user_id NOT IN (SELECT id FROM users WHERE reg_id IN ('22CS045', '22CS046'))`,
      // Present students stay present (seen now), the one who left stays quiet.
      [ago(3), ago(8), ago(12), ago(3), new Date(), ago(10), id],
    );
  }
}

export async function resultsDemo(db) {
  const live = [];
  for (const setup of QUIZZES) {
    const [[quiz]] = await db.execute('SELECT id, target_year FROM tests WHERE title = ? AND deleted_at IS NULL LIMIT 1', [setup.title]);
    if (!quiz) continue;
    await db.execute('UPDATE tests SET status = ?, opens_at = NULL, closes_at = ? WHERE id = ?', [setup.status, new Date(Date.now() + setup.closesIn * 3_600_000), quiz.id]);
    await fill(db, quiz, setup);
    if (setup.taking) live.push(quiz.id);
  }
  setInterval(() => keepAlive(db, live).catch((error) => console.error(error.message)), 30_000).unref();
}
