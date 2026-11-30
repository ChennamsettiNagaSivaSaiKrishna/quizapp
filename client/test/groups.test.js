import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupRows } from '../src/pages/coding/groups.js';

const rows = [
  { problemId: 1, userId: 7, title: 'Two Sum', name: 'Riya', regId: 'R1', team: 'Orbit', topicId: 3, topic: 'Loops' },
  { problemId: 2, userId: 8, title: 'Even or odd', name: 'Aditi', regId: 'A1', team: null, topicId: null, topic: null },
  { problemId: 1, userId: 8, title: 'Two Sum', name: 'Aditi', regId: 'A1', team: null, topicId: 3, topic: 'Loops' },
];
const shape = (groups) => groups.map((g) => [g.title, g.rows.length]);

test('no groups is null', () => assert.equal(groupRows(rows, 'none'), null));
test('groups keep the order their first row came in', () => {
  assert.deepEqual(shape(groupRows(rows, 'problem')), [['Two Sum', 2], ['Even or odd', 1]]);
  assert.deepEqual(shape(groupRows(rows, 'student')), [['Riya · R1', 1], ['Aditi · A1', 2]]);
});
test('rows without a team or topic are grouped together', () => {
  assert.deepEqual(shape(groupRows(rows, 'team')), [['Orbit', 1], ['No team', 2]]);
  assert.deepEqual(shape(groupRows(rows, 'topic')), [['Loops', 2], ['No topic', 1]]);
});
