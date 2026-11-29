// What a quiz's proctoring does: the defaults for each mode, and checking a faculty member's own choices.
// The camera is read on the student's device only; this decides what that device is asked to do.
import { fromJson } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';

/** Each face check: the event it records and how it starts out. */
export const FACE_CHECKS = {
  noFace: { event: 'no_face', on: true, seconds: 6, tell: true },
  manyFaces: { event: 'many_faces', on: true, seconds: 3, tell: true },
  lookAway: { event: 'look_away', on: true, seconds: 6, tell: false, degrees: 40 },
  phone: { event: 'phone', on: true, seconds: 2, tell: true, confidence: 45 },
};
export const FULLSCREEN = ['off', 'record', 'strict'];
export const CLIPBOARD = ['off', 'warn', 'record'];
export const MAX_PHOTOS = 10;
const RANGES = { seconds: [1, 60], degrees: [20, 70], confidence: [20, 90] };

const checkDefaults = ({ event, ...rest }) => ({ ...rest });

export function defaultsFor(mode) {
  const full = mode === 'full';
  return {
    cameraRequired: full,
    fullscreen: full ? 'record' : 'off',
    clipboard: full ? 'record' : 'warn',
    photos: 3,
    checks: Object.fromEntries(Object.entries(FACE_CHECKS).map(([name, check]) => [name, checkDefaults(check)])),
  };
}

function whole(value, label, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw v.bad(`${label} must be from ${min} to ${max}`);
  return value;
}

function oneOf(value, list, label) {
  if (!list.includes(value)) throw v.bad(`Choose what happens for ${label}`);
  return value;
}

const object = (value) => value && typeof value === 'object' && !Array.isArray(value);

/**
 * The faculty member's choices, complete and checked, or null for "use the mode's defaults".
 * Anything left out takes the default; anything unknown is dropped.
 */
export function readCustom(value, mode, base = defaultsFor(mode)) {
  if (value === null || value === undefined) return null;
  if (!object(value)) throw v.bad('Proctoring options are not valid');
  const pick = (source, key, fallback) => (Object.hasOwn(source, key) ? source[key] : fallback);

  const given = object(value.checks) ? value.checks : {};
  const checks = {};
  for (const [name, fallback] of Object.entries(base.checks)) {
    const own = object(given[name]) ? given[name] : {};
    const check = {
      on: v.bool(pick(own, 'on', fallback.on), 'Check on or off'),
      tell: v.bool(pick(own, 'tell', fallback.tell), 'Tell the student'),
    };
    for (const [key, [min, max]] of Object.entries(RANGES)) {
      if (key in fallback) check[key] = whole(pick(own, key, fallback[key]), `The ${key} setting`, min, max);
    }
    checks[name] = check;
  }

  return {
    cameraRequired: v.bool(pick(value, 'cameraRequired', base.cameraRequired), 'Camera required'),
    fullscreen: oneOf(pick(value, 'fullscreen', base.fullscreen), FULLSCREEN, 'fullscreen'),
    clipboard: oneOf(pick(value, 'clipboard', base.clipboard), CLIPBOARD, 'copy and paste'),
    photos: whole(pick(value, 'photos', base.photos), 'Photos per attempt', 0, MAX_PHOTOS),
    checks,
  };
}

/** Whether camera proctoring is switched on for the whole app. It is, until faculty turn it off. */
export async function cameraOn(db) {
  const [rows] = await db.query("SELECT value FROM settings WHERE name = 'camera_proctoring'");
  return rows.length ? fromJson(rows[0].value) !== false : true;
}

/**
 * What Settings says about proctoring: the camera switch, each mode's rules as the faculty left them,
 * and whether a quiz may have its own.
 */
export async function proctorSite(db) {
  const [rows] = await db.query("SELECT name, value FROM settings WHERE name IN ('camera_proctoring', 'proctor_rules', 'quiz_custom')");
  const saved = Object.fromEntries(rows.map((row) => [row.name, fromJson(row.value)]));
  const rules = {};
  for (const mode of ['warnings', 'full']) {
    // A saved value this version cannot read falls back, so an exam never fails over a setting.
    try {
      rules[mode] = readCustom(saved.proctor_rules?.[mode], mode) ?? defaultsFor(mode);
    } catch {
      rules[mode] = defaultsFor(mode);
    }
  }
  return { camera: saved.camera_proctoring !== false, rules, allowCustom: saved.quiz_custom !== false };
}

/**
 * What applies to an attempt, or null when the quiz is not proctored. Photos are for Full only.
 * With the camera switched off for the app, no quiz uses it: warnings and screen rules stay as set.
 */
export function effective(mode, custom, site = {}) {
  if (mode !== 'warnings' && mode !== 'full') return null;
  const camera = site.camera ?? true;
  const base = site.rules?.[mode] ?? defaultsFor(mode);
  // A quiz's own rules are kept, and used again if Settings allows them once more.
  const own = (site.allowCustom === false ? null : custom) ?? {};
  const checks = Object.fromEntries(Object.entries(base.checks).map(([name, check]) => [name, { ...check, ...own.checks?.[name] }]));
  const applied = { ...base, ...own, checks, photos: mode === 'full' ? (own.photos ?? base.photos) : 0, camera };
  if (camera) return applied;
  const none = Object.fromEntries(Object.entries(checks).map(([name, check]) => [name, { ...check, on: false }]));
  return { ...applied, cameraRequired: false, photos: 0, checks: none };
}

/** How long photos are kept and how much room they may take. */
export async function photoSettings(db) {
  const [rows] = await db.query("SELECT name, value FROM settings WHERE name IN ('photo_days', 'photo_ceiling_mb')");
  const saved = Object.fromEntries(rows.map((row) => [row.name, Number(row.value)]));
  const within = (value, min, max, fallback) => (Number.isInteger(value) && value >= min && value <= max ? value : fallback);
  const ceilingMb = within(saved.photo_ceiling_mb, 1, 2000, 100);
  return { days: within(saved.photo_days, 1, 365, 30), ceilingBytes: ceilingMb * 1024 * 1024 };
}
