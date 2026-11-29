// Marking. Answers are kept as the original option index (or the typed text) and marked here only.
const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;

/** Ignores extra spaces and one final "."; ignores case unless the question asks for it. */
export function normalise(value, matchCase) {
  let text = String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (text.length > 1 && text.endsWith('.')) text = text.slice(0, -1).trimEnd();
  return matchCase ? text : text.toLowerCase();
}

// Long digit strings are compared as text: as numbers they would lose their last digits.
const asNumber = (text) => (text.length <= 15 && NUMBER.test(text) ? Number(text) : null);

export function typedMatches(given, accepted, matchCase) {
  const mine = normalise(given, matchCase);
  if (!mine) return false;
  const value = asNumber(mine);
  return accepted.some((item) => {
    const theirs = normalise(item, matchCase);
    return mine === theirs || (value !== null && value === asNumber(theirs));
  });
}

export function isCorrect(question, given) {
  if (given === undefined || given === null || !question) return false;
  if (question.kind === 'typed') return typedMatches(given, question.accepted, question.matchCase);
  return given === question.answerIdx;
}

/** One mark per question on the student's own paper. `questions` is a Map by id. */
export function grade(paper, answers, questions) {
  const score = paper.filter((item) => isCorrect(questions.get(item.q), answers[item.q])).length;
  return { score, total: paper.length };
}
