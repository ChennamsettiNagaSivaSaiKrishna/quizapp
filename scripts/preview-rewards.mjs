// Sample XP, badges and activity for the preview, so the leaderboards and Achievements have something to show.
// Local preview only. Reset on every start.
import { addDays, dayOf } from '../server/src/modules/rewards/rules.js';

const XP = {
  '22CS112': 1140, '22CS103': 795, '22CS111': 795, '22CS045': 420, '22CS106': 390, '22CS101': 345, '22CS102': 300, '22CS105': 270,
  '22CS107': 240, '22CS108': 210, '22CS110': 195, '22CS113': 180, '22CS114': 150, '22CS115': 135, '22CS119': 510, '22CS120': 225,
  '22CS121': 165, '22CS116': 120, '22CS117': 90, '22CS118': 75, '22CS122': 60, '22CS123': 45,
};
// Badges the classmates show beside their names: [badge, tier].
const SHOWN = {
  '22CS112': [['starter', 3], ['streak', 2], ['topper', 1]],
  '22CS111': [['perfect', 2], ['starter', 2]],
  '22CS106': [['clean', 1]],
  '22CS119': [['ace', 2]],
};
const RANKED_QUIZ = 'Unit 1: arrays and strings';

export async function rewardsDemo(db, timeZone) {
  const [users] = await db.query("SELECT id, reg_id AS regId FROM users WHERE role = 'student'");
  const ids = new Map(users.map((user) => [user.regId, user.id]));
  const riya = ids.get('22CS045');

  for (const [regId, xp] of Object.entries(XP)) {
    if (ids.has(regId)) await db.execute('INSERT INTO user_xp (user_id, xp) VALUES (?, ?) ON DUPLICATE KEY UPDATE xp = VALUES(xp)', [ids.get(regId), xp]);
  }
  for (const [regId, badges] of Object.entries(SHOWN)) {
    for (const [badge, tier] of badges) {
      await db.execute('INSERT INTO user_badges (user_id, badge, tier, seen_tier, shown) VALUES (?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE shown = 1',
        [ids.get(regId), badge, tier, tier]);
    }
  }
  await db.execute('INSERT INTO user_profiles (user_id, anonymous) VALUES (?, 1) ON DUPLICATE KEY UPDATE anonymous = 1', [ids.get('22CS103')]);

  // The demo student: a current streak of 6 days, a best of 11, and days scattered over the year.
  const today = dayOf(new Date(), timeZone);
  const days = new Map();
  for (let back = 0; back < 6; back += 1) days.set(back, 1 + (back % 3));
  for (let back = 20; back < 31; back += 1) days.set(back, 1 + (back % 4));
  for (let back = 34; back < 360; back += 1) if ((back * 37) % 29 < 4) days.set(back, 1 + (back % 3));
  await db.execute('DELETE FROM activity_days WHERE user_id = ?', [riya]);
  for (const [back, hits] of days) await db.execute('INSERT INTO activity_days (user_id, day, hits) VALUES (?, ?, ?)', [riya, addDays(today, -back), hits]);

  // Two badges already announced; the ones her quizzes earn pop up on the first visit.
  await db.execute('DELETE FROM user_badges WHERE user_id = ?', [riya]);
  await db.execute("INSERT INTO user_badges (user_id, badge, tier, seen_tier, shown) VALUES (?, 'starter', 1, 1, 0), (?, 'streak', 2, 2, 1)", [riya, riya]);

  // A closed quiz that shows its ranking, with the demo student in it.
  const [[quiz]] = await db.execute('SELECT id FROM tests WHERE title = ? AND deleted_at IS NULL LIMIT 1', [RANKED_QUIZ]);
  if (!quiz) return;
  await db.execute('UPDATE tests SET show_leaderboard = 1 WHERE id = ?', [quiz.id]);
  await db.execute('DELETE FROM test_attempts WHERE test_id = ? AND user_id = ?', [quiz.id, riya]);
  const [questions] = await db.execute('SELECT id, kind, answer_idx FROM questions WHERE test_id = ? ORDER BY position', [quiz.id]);
  const paper = questions.map((q) => ({ q: q.id, k: q.kind, o: q.kind === 'typed' ? null : q.kind === 'tf' ? [0, 1] : [0, 1, 2, 3] }));
  const answers = Object.fromEntries(questions.map((q) => [q.id, q.kind === 'typed' ? '0' : q.answer_idx]));
  const finished = new Date(Date.now() - 48 * 3_600_000);
  await db.execute(
    `INSERT INTO test_attempts (test_id, user_id, attempt_no, paper, state, started_at, last_seen_at, submitted_at, reason, score, total, counted)
     VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'submitted', ?, ?, 1)`,
    [quiz.id, riya, JSON.stringify(paper), JSON.stringify({ answers, flags: [], visited: [], at: 0, rev: 1, srv: {} }),
      new Date(finished - 29 * 60_000), finished, finished, questions.length, questions.length],
  );
}
