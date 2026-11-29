// One student's paper: which questions, in what order, with options in what order.
// Seeded by quiz, student and attempt, and stored with the attempt, so a reload never changes it.
import { createHash } from 'node:crypto';

function seeded(seed) {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * `questions` are in the faculty's order. Each entry is { q: id, k: kind, o: option order }.
 * It holds nothing about which answer is right.
 */
export function buildPaper(questions, quiz, seed) {
  const random = seeded(seed);
  const want = Math.min(quiz.perStudent || questions.length, questions.length);
  let picked = shuffle(questions, random).slice(0, want);
  if (!quiz.shuffleQuestions) {
    const chosen = new Set(picked);
    picked = questions.filter((question) => chosen.has(question));
  }
  return picked.map((question) => {
    if (question.kind === 'typed') return { q: question.id, k: question.kind, o: null };
    const order = question.options.map((option, index) => index);
    // True / False keeps its order.
    return { q: question.id, k: question.kind, o: quiz.shuffleOptions && question.kind === 'mcq' ? shuffle(order, random) : order };
  });
}
