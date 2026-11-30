// The auto-check: a student's pasted Python is run on the problem's test cases in a separate, locked-down
// process (Pyodide, Python in WebAssembly), one at a time. Only the last printed line(s) are compared, so a
// name and roll number printed first do not matter. Free, and only on this server.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromJson } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';

export const TESTS_MAX = 20;
export const CODE_MAX = 20_000;
const PART_MAX = 2000;
const TIME_MS = 8000;

/** Test cases as faculty typed them: up to 20 of { input, output }, every output filled in. */
export function readTests(value) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length > TESTS_MAX) throw v.bad(`Give at most ${TESTS_MAX} test cases`);
  const tests = value.map((test) => ({
    input: typeof test?.input === 'string' ? test.input.replace(/\r\n/g, '\n').slice(0, PART_MAX) : '',
    output: typeof test?.output === 'string' ? test.output.replace(/\r\n/g, '\n').trim() : '',
  }));
  if (tests.some((test) => !test.output)) throw v.bad('Every test case needs its output');
  if (tests.some((test) => test.output.length > PART_MAX)) throw v.bad(`An output is longer than ${PART_MAX} characters`);
  return tests.length ? tests : null;
}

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

const FIXED_PRINT = /^print\((?:(["']).*\1|\d+)\)$/;
/**
 * The same code in a fingerprint: comments, spaces and blank lines left out, and the first lines that only
 * print a fixed name or roll number. Two students with one fingerprint sent the same code. Null for none.
 * shortcut: renamed variables still count as different; compare token shapes if copying that way shows up.
 */
export function codeKey(code) {
  const lines = String(code ?? '').split('\n').map((line) => withoutComment(line).replace(/\s+/g, '')).filter(Boolean);
  while (lines.length && FIXED_PRINT.test(lines[0])) lines.shift();
  return lines.length ? createHash('sha256').update(lines.join('\n')).digest('hex') : null;
}

const LABEL = /^\s*(?:sample |example |expected )?(input|output)\s*\d*\s*:?\s*/i;
/** "Input: 7 / Output: Odd" pairs written in a problem's text, as test cases. */
export function examplesIn(text) {
  const tests = [];
  let at = null; // { kind, lines }
  let input = null;
  const close = () => {
    if (!at) return;
    const body = at.lines.join('\n').trim();
    if (at.kind === 'input') input = body;
    else if (input !== null && body) {
      tests.push({ input, output: body });
      input = null;
    }
    at = null;
  };
  for (const line of String(text ?? '').replace(/\r\n/g, '\n').split('\n')) {
    const label = line.match(LABEL);
    if (label) {
      close();
      at = { kind: label[1].toLowerCase(), lines: [line.slice(label[0].length)].filter((part) => part.trim()) };
    } else if (at && line.trim()) at.lines.push(line);
    else if (at) close();
  }
  close();
  return tests.slice(0, TESTS_MAX);
}

/** The tests a problem is checked on: its own, or for a written problem the examples in its text. */
export function testsOf(problem) {
  const own = fromJson(problem.tests);
  if (Array.isArray(own) && own.length) return own;
  return problem.platform === 'own' ? examplesIn(problem.description) : [];
}

export const testsKey = (tests) => createHash('sha256').update(JSON.stringify(tests)).digest('hex').slice(0, 16);

const lines = (text) => String(text ?? '').replace(/\r\n/g, '\n').trim().split('\n').map((line) => line.trimEnd());
/**
 * Right when the last lines printed are the expected ones (spaces at line ends ignored). Returns
 * { result: 'pass' | 'fail' | 'error', note, detail: [{ input, want, got, ok }] }.
 */
export function judge(runs, tests) {
  const detail = tests.map((test, i) => {
    const run = runs[i] ?? { error: 'Did not run' };
    const want = lines(test.output);
    const got = lines(run.out).filter(Boolean);
    const ok = !run.error && got.slice(-want.length).join('\n') === want.join('\n');
    return { input: test.input, want: want.join('\n'), got: run.error ? `Error: ${run.error}` : got.slice(-want.length).join('\n'), ok };
  });
  const passed = detail.filter((test) => test.ok).length;
  const broke = detail.find((test) => test.got.startsWith('Error:'));
  return {
    result: passed === tests.length ? 'pass' : broke && !passed ? 'error' : 'fail',
    note: broke && !passed ? broke.got.slice(0, 160) : `${passed} of ${tests.length} tests passed`,
    detail,
  };
}

const RUNNER = join(dirname(fileURLToPath(import.meta.url)), 'runner.mjs');
const PYODIDE = join(dirname(createRequire(import.meta.url).resolve('pyodide/package.json')), 'pyodide.mjs');
// Node 22.13 and later call it --permission; earlier 22.x only knew the experimental name.
const LOCK = process.allowedNodeEnvironmentFlags.has('--permission') ? '--permission' : '--experimental-permission';

/** Runs code on each input in a fresh, locked process: no disk but Pyodide's own files, no programs, no secrets. */
export function runPython(code, inputs, timeMs = TIME_MS) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [
      LOCK, `--allow-fs-read=${dirname(PYODIDE)}${process.platform === 'win32' ? '\\*' : '/*'}`, `--allow-fs-read=${RUNNER}`,
      '--disallow-code-generation-from-strings', '--max-old-space-size=256', RUNNER, PYODIDE,
    ], { env: process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot ?? '' } : {}, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeMs);
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (out.length > 200_000) child.kill('SIGKILL');
    });
    child.on('error', () => {});
    child.on('close', () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out));
      } catch {
        resolve(inputs.map(() => ({ out: '', error: out.length > 200_000 ? 'Printed too much' : 'Took too long or stopped' })));
      }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify({ code, inputs }));
  });
}

/** One check at a time, so a burst of sends never piles up CPU or memory. */
export function oneAtATime() {
  let chain = Promise.resolve();
  const queue = (work) => {
    chain = chain.then(work).catch((error) => console.error('auto-check failed:', error.message));
    return chain;
  };
  return { queue, idle: () => chain };
}
