// The judgements made from what the camera shows. Nothing here touches the browser, so it is tested on its own.

// How far the nose tip stands in front of the eyes, as a share of the distance between them.
const NOSE_DEPTH = 0.55;
// A check that misses one look is not reset: detection flickers.
const GRACE_MS = 1500;

/**
 * How far the head is turned, in degrees, from where the nose sits between the eyes.
 * Takes the right eye, left eye and nose tip as points in pixels.
 */
export function headTurn([rightEye, leftEye, nose]) {
  const dx = leftEye.x - rightEye.x;
  const dy = leftEye.y - rightEye.y;
  const apart = Math.hypot(dx, dy);
  if (!apart) return 0;
  // Measured along the line of the eyes, so a tilted head is not a turned one.
  const off = ((nose.x - (rightEye.x + leftEye.x) / 2) * dx + (nose.y - (rightEye.y + leftEye.y) / 2) * dy) / apart;
  return Math.round((Math.atan(Math.abs(off) / apart / NOSE_DEPTH) * 180) / Math.PI);
}

/** Covered or in the dark: the picture is nearly black, or nearly one flat tone. `data` is RGBA pixels. */
export function isDark(data) {
  const pixels = data.length / 4;
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < data.length; i += 4) {
    const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += light;
    squares += light * light;
  }
  const mean = sum / pixels;
  return mean < 30 || Math.sqrt(Math.max(0, squares / pixels - mean * mean)) < 8;
}

/**
 * What one look at the camera means for each check. `faces` and `turn` are null when the device could not
 * tell, which is never held against the student. `phone` is null on a look that did not search for one.
 */
export function readLook({ faces, turn, phone, dark }, checks) {
  return {
    noFace: dark || faces === 0,
    manyFaces: faces > 1,
    lookAway: faces === 1 && turn !== null && turn >= checks.lookAway.degrees,
    phone,
  };
}

/** Fires a check once its condition has held for its time, and again only after it has cleared. */
export function createTimers(checks) {
  const state = {};
  return (seen, now) => {
    const fired = [];
    const active = [];
    for (const [name, check] of Object.entries(checks)) {
      if (!check.on) continue;
      let held = state[name];
      if (seen[name] === true) {
        held ??= state[name] = { since: now, last: now, fired: false };
        held.last = now;
        if (!held.fired && now - held.since >= check.seconds * 1000) {
          held.fired = true;
          fired.push({ name, seconds: Math.round((now - held.since) / 1000) });
        }
      } else if (held && seen[name] === false && now - held.last >= GRACE_MS) {
        delete state[name];
        held = undefined;
      }
      if (held?.fired) active.push(name);
    }
    return { fired, active };
  };
}
