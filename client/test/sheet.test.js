import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueDay } from '../src/pages/people/sheetFile.js';

test('a due day is read from an Excel date or day first, and anything else is left for the server', () => {
  for (const [given, day] of [['47822', '2030-12-05'], ['47822.5', '2030-12-05'], ['5/12/2030', '2030-12-05'], ['05-12-2030', '2030-12-05'], ['05.12.2030', '2030-12-05'], ['2030-12-05', '2030-12-05'], ['next week', 'next week'], ['', '']]) {
    assert.equal(dueDay(given), day, given);
  }
});
