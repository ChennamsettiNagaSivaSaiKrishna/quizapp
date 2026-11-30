import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupTitle, reviewQuery } from '../src/pages/coding/groups.js';

const NO_FILTER = { q: '', topic: '', team: '', days: '', same: false };

test('a plain list asks only for the view, and page 1 is left out', () => {
  assert.equal(reviewQuery({ view: 'waiting', filter: NO_FILTER }), 'view=waiting');
  assert.equal(reviewQuery({ view: 'waiting', late: true, filter: NO_FILTER, page: 3 }), 'view=waiting&late=1&page=3');
});
test('filters go with it, a tick as 1', () => {
  assert.equal(reviewQuery({ view: 'confirmed', filter: { ...NO_FILTER, q: 'riya k', topic: '0', same: true } }), 'view=confirmed&q=riya+k&topic=0&same=1');
});
test('grouped: the open group, the first by default, or none', () => {
  assert.equal(reviewQuery({ view: 'waiting', filter: NO_FILTER, group: 'problem' }), 'view=waiting&group=problem');
  assert.equal(reviewQuery({ view: 'waiting', filter: NO_FILTER, group: 'team', fold: 0, page: 2 }), 'view=waiting&group=team&open=0&page=2');
  assert.equal(reviewQuery({ view: 'waiting', filter: NO_FILTER, group: 'student', fold: null }), 'view=waiting&group=student&open=none');
});
test('groups without a team or topic have a name', () => {
  assert.equal(groupTitle('team', { title: null }), 'No team');
  assert.equal(groupTitle('topic', { title: null }), 'No topic');
  assert.equal(groupTitle('problem', { title: 'Two Sum' }), 'Two Sum');
});
