import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeWords, compareShot, rollIn } from '../src/pages/coding/screenCheck.js';

const EVEN_ODD = 'print("Riya Kulkarni")\nprint("22CS045")\nn = int(input())\nif n % 2 == 0:\n    print("Even")\nelse:\n    print("Odd")';
// What a reader might make of a screenshot of it: look-alike letters, lost quotes, the run below.
const READ_RIGHT = 'print(Riya Kulkarni)\nprint("22CS045")\nn = int(input())\nif n % 2 == 0:\n    print(Even)\nelse:\n    print("0dd")\n\nRiya Kulkarni\n22CS045\n7\nOdd';
const READ_OTHER = 'n=int(input())\nif(n>0):\n    print("positive")\n\n5\npositive';

test('the code’s own words leave out the name lines and Python’s words', () => {
  assert.deepEqual(codeWords(EVEN_ODD).map((w) => w.show), ['"Even"', '"Odd"', '% 2', '== 0', 'if n % 2 == 0:', 'print("Even")', 'print("Odd")']);
  assert.deepEqual(codeWords('# Riya 22CS045\nprint("Riya")\ntotal = price * 2 # two\nprint(total)').map((w) => w.show),
    ['total', 'price', '* 2', 'total = price * 2', 'print(total)']);
});

test('what Tesseract really read from a friend’s screenshot: 0 read as @, curly quotes', () => {
  const read = 'print("Ravi Teja")\n\nprint("22Cs@45")\n\nn = int(input())\n\nif n > @:\nprint(“positive")\n';
  assert.deepEqual(compareShot(read, 'print("Mohan Member")\nn = int(input())\nprint(n * 2)', '22CS091'),
    { code: 'mismatch', missing: ['* 2', 'print(n * 2)'], roll: 'other', other: '22CS045' });
});

test('a screenshot of the same code matches, despite misread letters', () => {
  assert.deepEqual(compareShot(READ_RIGHT, EVEN_ODD, '22CS045'), { code: 'match', missing: [], roll: 'ok' });
});

test('a screenshot of other code does not match, and says what is missing', () => {
  const found = compareShot(READ_OTHER, EVEN_ODD, '22CS045');
  assert.equal(found.code, 'mismatch');
  assert.deepEqual(found.missing, ['"Even"', '"Odd"', '% 2', '== 0']);
  assert.equal(found.roll, 'none');
});

test('the roll number: the student’s own, one misread letter, someone else’s, or none', () => {
  assert.equal(rollIn('# 22CS045', '22CS045').roll, 'ok');
  assert.equal(rollIn('# 22C5O45', '22CS045').roll, 'ok', 'O for 0 and 5 for S');
  assert.deepEqual(rollIn('print("Ravi")\nprint("22CS091")', '22CS045'), { roll: 'other', other: '22CS091' });
  assert.equal(rollIn('print("Ravi")', '22CS045').roll, 'none');
  assert.equal(rollIn('anything', null), null);
});

test('too little text is not a verdict', () => {
  assert.equal(compareShot('', EVEN_ODD, '22CS045').code, 'unread');
  assert.equal(compareShot('a blurry  picture', EVEN_ODD, '22CS045').code, 'unread');
});
