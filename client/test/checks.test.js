import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createTimers, headTurn, isDark, readLook } from '../src/proctor/checks.js';

const eyes = (noseX, noseY = 130) => [{ x: 80, y: 100 }, { x: 140, y: 100 }, { x: noseX, y: noseY }];

describe('head turn', () => {
  test('a nose midway between the eyes is facing the screen', () => assert.equal(headTurn(eyes(110)), 0));
  test('grows as the nose moves to either side', () => {
    assert.equal(headTurn(eyes(137.7)), 40);
    assert.equal(headTurn(eyes(82.3)), 40);
    assert.ok(headTurn(eyes(120)) < headTurn(eyes(135)));
  });
  test('a tilted head is not a turned one', () => {
    // The same straight face rotated by 90 degrees.
    assert.equal(headTurn([{ x: 100, y: 80 }, { x: 100, y: 140 }, { x: 70, y: 110 }]), 0);
  });
  test('points on top of each other are not a turn', () => assert.equal(headTurn([{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 9, y: 9 }]), 0));
});

const picture = (value, spread = 0) => Uint8ClampedArray.from({ length: 400 }, (_, i) => (i % 4 === 3 ? 255 : value + (i % 8 < 4 ? -spread : spread)));

test('a black or flat picture is dark, a normal one is not', () => {
  assert.equal(isDark(picture(10, 5)), true);
  assert.equal(isDark(picture(180)), true);
  assert.equal(isDark(picture(120, 60)), false);
});

const CHECKS = {
  noFace: { on: true, seconds: 6 }, manyFaces: { on: true, seconds: 3 }, lookAway: { on: true, seconds: 6, degrees: 40 }, phone: { on: true, seconds: 2 },
};

test('what cannot be told is never held against the student', () => {
  const unknown = readLook({ faces: null, turn: null, phone: null, dark: false }, CHECKS);
  assert.deepEqual(unknown, { noFace: false, manyFaces: false, lookAway: false, phone: null });
  assert.equal(readLook({ faces: null, turn: null, phone: null, dark: true }, CHECKS).noFace, true);
  assert.equal(readLook({ faces: 1, turn: 39, phone: false, dark: false }, CHECKS).lookAway, false);
  assert.equal(readLook({ faces: 1, turn: 40, phone: false, dark: false }, CHECKS).lookAway, true);
  assert.equal(readLook({ faces: 2, turn: null, phone: false, dark: false }, CHECKS).manyFaces, true);
});

describe('timers', () => {
  const run = (timers, seen, from, to, step = 600) => {
    const fired = [];
    for (let at = from; at <= to; at += step) fired.push(...timers(seen, at).fired);
    return fired;
  };

  test('fires once after its time, then only after it has cleared', () => {
    const timers = createTimers(CHECKS);
    assert.deepEqual(run(timers, { noFace: true }, 0, 5400), []);
    assert.deepEqual(run(timers, { noFace: true }, 6000, 20000), [{ name: 'noFace', seconds: 6 }]);
    assert.deepEqual(run(timers, { noFace: false }, 20600, 23000), []);
    assert.equal(run(timers, { noFace: true }, 23600, 31000).length, 1);
  });

  test('one missed look does not restart the wait', () => {
    const timers = createTimers(CHECKS);
    run(timers, { noFace: true }, 0, 3000);
    timers({ noFace: false }, 3600);
    assert.equal(run(timers, { noFace: true }, 4200, 6600).length, 1);
  });

  test('a look that did not search for a phone changes nothing, and checks that are off never fire', () => {
    const timers = createTimers({ ...CHECKS, manyFaces: { on: false, seconds: 1 } });
    timers({ phone: true, manyFaces: true }, 0);
    timers({ phone: null, manyFaces: true }, 1200);
    const last = timers({ phone: true, manyFaces: true }, 2400);
    assert.deepEqual(last.fired, [{ name: 'phone', seconds: 2 }]);
    assert.deepEqual(last.active, ['phone']);
  });
});
