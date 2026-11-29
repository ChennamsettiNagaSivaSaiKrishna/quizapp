// Sample proctoring records for the preview, so Proctoring review has something at every level.
// Local preview only. The pictures are drawings (scripts/preview-photos), not people.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const QUIZZES = ['Unit 3 test: trees and heaps', 'Unit 1: arrays and strings'];
const picture = (name) => readFileSync(fileURLToPath(new URL(`./preview-photos/${name}.jpg`, import.meta.url)));
const after = (attempt, seconds) => new Date(attempt.startedAt.getTime() + seconds * 1000);

/** The same unusual wrong answer to every question that has one, as two students sharing answers would give. */
const sameWrong = (questions) => Object.fromEntries(questions.filter((q) => q.kind !== 'tf').map((q) => [q.id, q.kind === 'typed' ? '7' : (q.answer_idx + 2) % 4]));

async function record(db, photoDir, attempt, { events = [], photos = [], warnings = [] }) {
  for (const [type, seconds, detail] of events) {
    await db.execute('INSERT INTO proctor_events (attempt_id, type, detail, created_at) VALUES (?, ?, ?, ?)',
      [attempt.id, type, detail ? JSON.stringify(detail) : null, after(attempt, seconds)]);
  }
  for (const [type, seconds] of warnings) {
    await db.execute('INSERT INTO proctor_events (attempt_id, type, created_at) VALUES (?, ?, ?)', [attempt.id, type, after(attempt, seconds)]);
  }
  for (const [name, reason, seconds] of photos) {
    const data = picture(name);
    const fileName = `${attempt.id}-${after(attempt, seconds).getTime()}-0000000000${String(seconds % 100).padStart(2, '0')}.jpg`;
    writeFileSync(join(photoDir, fileName), data);
    await db.execute('INSERT INTO proctor_captures (attempt_id, file_name, bytes, reason, created_at) VALUES (?, ?, ?, ?, ?)',
      [attempt.id, fileName, data.length, reason, after(attempt, seconds)]);
  }
  await db.execute('UPDATE test_attempts SET violations = ?, cam_ok = 1 WHERE id = ?', [warnings.length, attempt.id]);
}

export async function proctoringDemo(db, photoDir) {
  // The sample attempts are made afresh on each start, and so are their photos.
  rmSync(photoDir, { recursive: true, force: true });
  mkdirSync(photoDir, { recursive: true });

  for (const title of QUIZZES) {
    const [[quiz]] = await db.execute('SELECT id FROM tests WHERE title = ? AND deleted_at IS NULL LIMIT 1', [title]);
    if (!quiz) continue;
    await db.execute("UPDATE tests SET proctored = 'full' WHERE id = ?", [quiz.id]);
    const [attempts] = await db.execute(
      'SELECT id, started_at AS startedAt, state, total FROM test_attempts WHERE test_id = ? AND submitted_at IS NOT NULL ORDER BY user_id', [quiz.id]);
    if (attempts.length < 8) continue;
    const [questions] = await db.execute('SELECT id, kind, answer_idx FROM questions WHERE test_id = ? ORDER BY position', [quiz.id]);
    await db.execute('UPDATE test_attempts SET cam_ok = 1, violations = 0, reason = ? WHERE test_id = ? AND submitted_at IS NOT NULL', ['submitted', quiz.id]);

    // Two students with the same wrong answers.
    for (const attempt of [attempts[1], attempts[2]]) {
      const state = typeof attempt.state === 'string' ? JSON.parse(attempt.state) : attempt.state;
      Object.assign(state.answers, sameWrong(questions));
      await db.execute('UPDATE test_attempts SET state = ?, score = ? WHERE id = ?',
        [JSON.stringify(state), questions.filter((q) => q.kind === 'tf' && state.answers[q.id] === q.answer_idx).length, attempt.id]);
    }

    await record(db, photoDir, attempts[1], {
      events: [['phone', 132, { seconds: 4 }], ['many_faces', 280, { seconds: 5 }], ['clipboard', 342, { action: 'paste' }]],
      warnings: [['tab', 75], ['window', 390]],
      photos: [['start', 'start', 4], ['phone', 'phone', 133], ['two', 'many_faces', 281]],
    });
    // A very quick, full-marks paper.
    await db.execute('UPDATE test_attempts SET score = total, submitted_at = started_at + INTERVAL 31 SECOND WHERE id = ?', [attempts[4].id]);
    await record(db, photoDir, attempts[4], { photos: [['start', 'start', 4]] });
    await record(db, photoDir, attempts[6], { warnings: [['tab', 95]], photos: [['start', 'start', 4]] });
    await record(db, photoDir, attempts[7], {
      events: [['no_face', 61, { seconds: 8 }], ['no_face', 204, { seconds: 11 }], ['fullscreen_exit', 230], ['check_unavailable', 2, { check: 'phone' }]],
      photos: [['start', 'start', 4], ['empty', 'no_face', 62]],
    });
  }
}
