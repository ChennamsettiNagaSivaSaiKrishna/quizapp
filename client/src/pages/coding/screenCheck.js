// Compares the text read from a student's screenshots with the code they pasted and their roll number.
// Reading is never perfect, so both sides are folded the same way: lower case, look-alike characters made
// one (o→0, i/l/|→1), and everything but letters, digits and operators dropped.

const COMMON = new Set(('and as assert break class continue def del elif else except false finally for from global if import in is '
  + 'lambda none nonlocal not or pass raise return true try while with yield print input int float str len range list '
  + 'dict set abs max min sum round type map split strip lower upper append format end sep').split(' '));
const LOOK = { o: '0', '@': '0', i: '1', l: '1', '|': '1' };
const FIXED_PRINT = /^print\((?:(["']).*\1|\d+)\)$/;
// Lines every solution has, like n = int(input()), say nothing about this one.
const READ_LINE = /^\w+\s*=\s*(?:\w+\()?input\(/;
const MIN_TEXT = 20;

export const fold = (text) => String(text ?? '').toLowerCase().replace(/[oil|@]/g, (c) => LOOK[c]).replace(/[^a-z0-9%=<>+*/-]/g, '');

/** A line without its # comment, leaving a # inside quotes alone. */
function withoutComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quote) {
      if (c === '\\') i += 1;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '#') return line.slice(0, i);
  }
  return line;
}

/** The words that make this code itself: what it prints, its own names, sums like % 2, and its lines. */
export function codeWords(code) {
  const lines = String(code ?? '').split('\n').map(withoutComment).filter((line) => line.trim());
  // The first lines that only print a name or roll number say nothing about the solution.
  while (lines.length && FIXED_PRINT.test(lines[0].replace(/\s+/g, ''))) lines.shift();
  const text = lines.join('\n');
  const words = [];
  const add = (show, key) => key.length >= 2 && !words.some((w) => w.key === key) && words.push({ show, key });
  for (const [, , inside] of text.matchAll(/(["'])(.*?)\1/g)) {
    for (const [word] of inside.matchAll(/[A-Za-z0-9]{2,}/g)) add(`"${word}"`, fold(word));
  }
  const bare = text.replace(/(["'])(.*?)\1/g, ' ');
  for (const [word] of bare.matchAll(/[A-Za-z_]\w*/g)) if (!COMMON.has(word.toLowerCase())) add(word, fold(word));
  for (const [, op, n] of bare.matchAll(/(\*\*|\/\/|[=!<>]=|[%<>*/+-])\s*(\d+)/g)) add(`${op} ${n}`, fold(`${op}${n}`));
  for (const line of lines) {
    const key = fold(line);
    if (key.length >= 5 && !READ_LINE.test(line.trim())) add(line.trim(), key);
  }
  return words.slice(0, 16);
}

const differences = (a, b) => [...a].filter((c, i) => c !== b[i]).length;

/** Whether the roll number in the screenshot is this student's: ok, other (with the one found) or none. */
export function rollIn(text, regId) {
  const own = fold(regId);
  if (!own) return null;
  if (fold(text).includes(own)) return { roll: 'ok' };
  const candidates = String(text ?? '').split(/[^A-Za-z0-9@|]+/).filter((t) => /\d.*\d.*\d/.test(t)).map(fold).filter((t) => t.length === own.length);
  // One misread character is still the student's own.
  if (candidates.some((t) => differences(t, own) <= 1)) return { roll: 'ok' };
  if (!candidates.length) return { roll: 'none' };
  const other = candidates.reduce((best, t) => (differences(t, own) < differences(best, own) ? t : best));
  return { roll: 'other', other: other.toUpperCase() };
}

/**
 * What the screenshot text says about the pasted code: `code` is match, mismatch, or unread (too little text),
 * with the code's words not found; `roll` as in rollIn. Half the words found counts as a match.
 */
export function compareShot(text, code, regId) {
  const hay = fold(text);
  if (hay.length < MIN_TEXT) return { code: 'unread', missing: [], roll: null };
  const words = codeWords(code);
  const missing = words.filter((w) => !hay.includes(w.key)).map((w) => w.show);
  const result = !words.length ? null : (words.length - missing.length) / words.length >= 0.5 ? 'match' : 'mismatch';
  return { code: result, missing: result === 'mismatch' ? missing.slice(0, 4) : [], ...rollIn(text, regId) };
}
