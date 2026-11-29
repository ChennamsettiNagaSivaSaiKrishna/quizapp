// The integrity report: plain points for plain facts, so every level can be explained.
// It only points at attempts worth a look. A person decides what happened.
import { isCorrect, normalise } from '../attempts/grade.js';

export const FAST = { percent: 80, secondsPerQuestion: 8 };
export const SHARED_MIN = 3;
export const LEVELS = [['high', 6], ['medium', 3], ['low', 1], ['clear', 0]];

const times = (n) => `${n} ${n === 1 ? 'time' : 'times'}`;

/**
 * Pairs of students who gave the same wrong answer on 3 or more questions.
 * A wrong answer that much of the class chose proves nothing, so only rarer ones count.
 * True/False is left out: it has only one wrong answer.
 */
export function sharedWrong(attempts, questions) {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const takers = new Set(attempts.map((attempt) => attempt.userId)).size;
  const rare = Math.max(3, Math.floor(takers / 4));

  const choices = new Map(); // "question|answer" -> the attempts that gave it
  for (const attempt of attempts) {
    if (!attempt.submittedAt) continue;
    for (const [key, value] of Object.entries(attempt.state.answers ?? {})) {
      const question = byId.get(Number(key));
      if (!question || question.kind === 'tf' || isCorrect(question, value)) continue;
      const same = `${key}|${question.kind === 'typed' ? normalise(value, question.matchCase) : value}`;
      if (!choices.has(same)) choices.set(same, []);
      choices.get(same).push(attempt);
    }
  }

  const pairs = new Map(); // "attempt|attempt" -> how many questions
  for (const group of choices.values()) {
    if (new Set(group.map((attempt) => attempt.userId)).size > rare) continue;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (group[i].userId === group[j].userId) continue;
        const key = group[i].id < group[j].id ? `${group[i].id}|${group[j].id}` : `${group[j].id}|${group[i].id}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }

  const regIds = new Map(attempts.map((attempt) => [attempt.id, attempt.regId]));
  const found = new Map(); // attempt -> Map(other student -> most questions shared)
  const note = (id, other, count) => {
    if (!found.has(id)) found.set(id, new Map());
    const mine = found.get(id);
    mine.set(other, Math.max(count, mine.get(other) ?? 0));
  };
  for (const [key, count] of pairs) {
    if (count < SHARED_MIN) continue;
    const [a, b] = key.split('|').map(Number);
    note(a, regIds.get(b), count);
    note(b, regIds.get(a), count);
  }
  return new Map([...found].map(([id, others]) => [id, [...others].map(([regId, count]) => ({ regId, count })).sort((x, y) => y.count - x.count)]));
}

/** Points, level and reasons for one attempt. */
export function assess({ attempt, events, mode, shared = [], seconds }) {
  const reasons = [];
  let points = 0;
  const add = (value, reason) => {
    points += value;
    reasons.push(reason);
  };
  const count = (type) => events[type] ?? 0;

  if (attempt.violations) add(Math.min(attempt.violations, 3), `${attempt.violations} ${attempt.violations === 1 ? 'warning' : 'warnings'}`);
  if (attempt.reason === 'violations') add(2, 'Submitted automatically after 3 warnings');
  if (count('many_faces')) add(Math.min(count('many_faces') * 2, 4), `More than one face seen ${times(count('many_faces'))}`);
  if (count('phone')) add(Math.min(count('phone') * 2, 4), `Phone in view ${times(count('phone'))}`);
  if (count('no_face')) add(Math.min(count('no_face'), 3), `No face seen ${times(count('no_face'))}`);
  // A glance away is normal; only a habit of it counts.
  if (count('look_away') >= 3) add(1, `Looked away ${times(count('look_away'))}`);
  if (count('camera_off')) add(2, 'Camera turned off during the quiz');
  else if (mode === 'full' && attempt.camOk === 0) add(1, 'Started without a camera');
  if (count('fullscreen_exit')) add(Math.min(count('fullscreen_exit'), 2), `Left fullscreen ${times(count('fullscreen_exit'))}`);
  if (count('clipboard')) add(Math.min(count('clipboard'), 2), `Tried to copy or paste ${times(count('clipboard'))}`);

  const percent = attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0;
  if (attempt.submittedAt && percent >= FAST.percent && seconds < attempt.total * FAST.secondsPerQuestion) {
    add(3, `Scored ${percent}% in ${seconds} s, under ${FAST.secondsPerQuestion} s a question`);
  }
  if (shared.length) {
    const named = shared.slice(0, 3).map((other) => `${other.regId} on ${other.count} questions`).join(', ');
    add(3, `Same wrong answers as ${named}${shared.length > 3 ? ` and ${shared.length - 3} more` : ''}`);
  }

  return { points, level: LEVELS.find(([, from]) => points >= from)[0], reasons };
}
