import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rows } from '../src/pages/labs/report.js';

const data = {
  labs: [
    { id: 1, title: 'Lab 1', opensAt: '2026-12-01T04:30:00Z', max: 15, problems: [{ id: 11, title: 'Sum', marks: 10 }, { id: 12, title: 'Rev', marks: 5 }] },
    { id: 2, title: 'Lab 2', opensAt: '2026-12-08T04:30:00Z', max: 20, problems: [{ id: 21, title: 'Primes', marks: 20 }] },
  ],
  students: [
    { regId: 'A1', name: 'Riya', section: 'A', labs: { 1: { total: 8, sent: 2, checked: 1, waiting: 2, extras: 2, extraMarks: 4, extraWaiting: 1, marks: { 11: 8, 12: 'sent' } }, 2: { total: 18, sent: 1, checked: 1, waiting: 0, extras: 0, extraMarks: 0, extraWaiting: 0, marks: { 21: 18 } } } },
    { regId: 'A2', name: 'Ravi', section: 'A', labs: { 1: { absent: true }, 2: null } },
  ],
};

test('one lab: each problem, the extra marks added into the total; absent students say so', () => {
  const one = rows({ ...data, labs: [data.labs[0]] }, false);
  assert.deepEqual(one.head, ['Roll no', 'Student', 'Section', '1. Sum (10)', '2. Rev (5)', 'Extra marks', 'Total (15)']);
  assert.deepEqual(one.body, [['A1', 'Riya', 'A', 8, 'Not marked', '4 (1 not marked)', 12], ['A2', 'Ravi', 'A', '', '', '', 'Absent']]);
});

test('till now: every lab added up, not-in-the-lab apart from absent', () => {
  const all = rows(data, true);
  assert.deepEqual(all.head, ['Roll no', 'Student', 'Section', 'Lab 1 (15)', 'Lab 2 (20)', 'Total (35)', 'Labs absent']);
  assert.deepEqual(all.body, [['A1', 'Riya', 'A', '12 (2 not marked)', 18, 30, 0], ['A2', 'Ravi', 'A', 'Absent', '—', 0, 1]]);
});
