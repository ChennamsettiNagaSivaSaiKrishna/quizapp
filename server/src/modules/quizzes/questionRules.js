// What makes a question valid. Question text is plain text; the screens never render it as HTML.
import * as v from '../../lib/validate.js';

export const MAX_QUESTIONS = 500;
export const TYPE_NAMES = { mcq: 'Multiple choice', tf: 'True / False', typed: 'Typed answer' };

/** Like v.text, but keeps line breaks. */
function block(value, label, { max, required = true }) {
  if (value === undefined || value === null || String(value).trim() === '') {
    if (required) throw v.bad(`${label} is required`);
    return null;
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw v.bad(`${label} is not valid`);
  const clean = String(value).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (!clean) throw v.bad(`${label} is required`);
  if (clean.length > max) throw v.bad(`${label} is longer than ${max} characters`);
  return clean;
}

function choiceList(value) {
  if (!Array.isArray(value)) throw v.bad('Give 2 to 6 options');
  const options = value.map((item) => String(item ?? '').trim());
  while (options.length && !options.at(-1)) options.pop();
  if (options.length < 2 || options.length > 6) throw v.bad('Give 2 to 6 options');
  if (options.some((item) => !item)) throw v.bad('An option in the middle is empty');
  if (options.some((item) => item.length > 500)) throw v.bad('An option is longer than 500 characters');
  if (new Set(options.map((item) => item.toLowerCase())).size !== options.length) throw v.bad('Two options are the same');
  return options;
}

function acceptedList(value, matchCase) {
  if (!Array.isArray(value)) throw v.bad('Give at least one accepted answer');
  const seen = new Set();
  const list = [];
  for (const raw of value) {
    const item = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!item) continue;
    if (item.length > 300) throw v.bad('An accepted answer is longer than 300 characters');
    const key = matchCase ? item : item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(item);
    }
  }
  if (!list.length) throw v.bad('Give at least one accepted answer');
  if (list.length > 20) throw v.bad('At most 20 accepted answers');
  return list;
}

/** Returns column values for the questions table. `allowed` is the quiz's chosen types. */
export function readQuestion(input, allowed) {
  const kind = input?.kind;
  if (!allowed.includes(kind)) throw v.bad('That question type is not chosen for this quiz');
  const question = {
    kind,
    body: block(input.body, 'Question', { max: 2000 }),
    explanation: block(input.explanation, 'Explanation', { max: 2000, required: false }),
    options: null,
    answer_idx: null,
    accepted: null,
    match_case: 0,
  };
  if (kind === 'typed') {
    question.match_case = input.matchCase === true ? 1 : 0;
    question.accepted = acceptedList(input.accepted, question.match_case);
    return question;
  }
  question.options = kind === 'tf' ? ['True', 'False'] : choiceList(input.options);
  const answer = Number(input.answerIdx);
  if (input.answerIdx === null || input.answerIdx === '' || !Number.isInteger(answer) || answer < 0 || answer >= question.options.length) {
    throw v.bad('Mark the correct answer');
  }
  question.answer_idx = answer;
  return question;
}

const TYPE_WORDS = new Map([
  ['mcq', 'mcq'], ['multiple choice', 'mcq'], ['multiplechoice', 'mcq'],
  ['tf', 'tf'], ['true/false', 'tf'], ['true / false', 'tf'], ['true or false', 'tf'], ['truefalse', 'tf'],
  ['typed', 'typed'], ['typed answer', 'typed'], ['short answer', 'typed'], ['fill in the blank', 'typed'],
]);

/**
 * A spreadsheet row -> the shape readQuestion takes.
 * Columns: type (only with several types), question, options[], answer, explanation.
 */
export function fromRow(row, allowed) {
  const word = String(row?.type ?? '').trim().toLowerCase();
  let kind = TYPE_WORDS.get(word);
  if (!word && allowed.length === 1) kind = allowed[0];
  if (!kind) throw v.bad(word ? `Unknown type "${word.slice(0, 30)}"` : 'Fill in the Type column');
  if (!allowed.includes(kind)) throw v.bad(`${TYPE_NAMES[kind]} is not chosen for this quiz`);

  const answer = String(row.answer ?? '').trim();
  const base = { kind, body: row.question, explanation: row.explanation };
  if (kind === 'typed') return { ...base, accepted: answer.split('|') };
  if (kind === 'tf') {
    const index = ['true', 't', 'a'].includes(answer.toLowerCase()) ? 0 : ['false', 'f', 'b'].includes(answer.toLowerCase()) ? 1 : null;
    if (index === null) throw v.bad('Answer must be True or False');
    return { ...base, answerIdx: index };
  }
  const options = Array.isArray(row.options) ? row.options : [];
  const letter = answer.toUpperCase();
  if (!/^[A-F]$/.test(letter)) throw v.bad('Answer must be the letter of the correct option, A to F');
  const index = letter.charCodeAt(0) - 65;
  if (!String(options[index] ?? '').trim()) throw v.bad(`Answer ${letter} points to an empty option`);
  return { ...base, options, answerIdx: index };
}
