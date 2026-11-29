// What the exam page may save. Anything that does not fit the student's own paper is refused.
import * as v from '../../lib/validate.js';

export const MAX_TYPED = 300;

export const emptyState = () => ({ answers: {}, flags: [], visited: [], at: 0, rev: 0, srv: {} });

export function readState(body, paper) {
  const items = new Map(paper.map((item) => [item.q, item]));
  const itemFor = (key) => {
    const item = items.get(Number(key));
    if (!item) throw v.bad('That question is not on your paper');
    return item;
  };

  const given = body?.answers ?? {};
  if (typeof given !== 'object' || Array.isArray(given)) throw v.bad('Answers are not valid');
  const answers = {};
  for (const [key, value] of Object.entries(given)) {
    const item = itemFor(key);
    if (value === null || value === '') continue;
    if (item.k === 'typed') {
      if (typeof value !== 'string' || value.length > MAX_TYPED) throw v.bad(`A typed answer is at most ${MAX_TYPED} characters`);
      answers[item.q] = value;
    } else {
      if (!Number.isInteger(value) || !item.o.includes(value)) throw v.bad('That is not one of the options');
      answers[item.q] = value;
    }
  }

  const marked = (list) => {
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length > paper.length) throw v.bad('The question list is not valid');
    return [...new Set(list.map((key) => itemFor(key).q))];
  };
  const whole = (value, max) => (Number.isInteger(value) && value >= 0 && value <= max ? value : 0);

  return {
    answers,
    flags: marked(body?.flags),
    visited: marked(body?.visited),
    at: whole(body?.at, paper.length - 1),
    rev: whole(body?.rev, 1_000_000_000),
  };
}
