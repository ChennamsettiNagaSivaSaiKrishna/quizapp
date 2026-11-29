// Reading and checking what the faculty member typed for a quiz.
import * as v from '../../lib/validate.js';
import { readCustom } from '../proctoring/config.js';

export const QUESTION_TYPES = ['mcq', 'tf', 'typed'];
export const PROCTOR_MODES = ['off', 'warnings', 'full'];
export const MAX_AUDIENCE = 5000;

function whole(value, label, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw v.bad(`${label} must be from ${min} to ${max}`);
  return number;
}

/** An ISO time with a zone, or null. The browser converts from local time. */
export function time(value, label) {
  if (value === null || value === undefined || value === '') return null;
  const ok = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(value);
  const date = ok ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2020 || date.getUTCFullYear() > 2100) throw v.bad(`${label} is not a valid date and time`);
  date.setUTCMilliseconds(0);
  return date;
}

function types(value, allowed) {
  if (!Array.isArray(value) || !value.length) throw v.bad('Choose at least one question type');
  const chosen = [...new Set(value)];
  if (!chosen.every((type) => allowed.includes(type))) throw v.bad('That question type is not available');
  return QUESTION_TYPES.filter((type) => chosen.includes(type));
}

export const DEFAULTS = {
  subjectId: null, durationMin: 30, minSubmitMin: 0, opensAt: null, closesAt: null, visibility: 'all', targetYear: null,
  maxAttempts: 1, questionsPerStudent: null, shuffleQuestions: true, shuffleOptions: false, allowReport: false,
  showLeaderboard: false, proctored: 'off', proctorCustom: null, questionTypes: ['mcq'],
};

/**
 * Turns a request body into column values. `current` is the quiz as it is now (or the defaults),
 * so a partial update is checked against the whole result.
 */
export function readSettings(body, current, options) {
  const has = (key) => body && Object.hasOwn(body, key);
  const pick = (key) => (has(key) ? body[key] : current[key]);

  const title = v.text(pick('title'), 'Title', { max: 200 });
  if (title.length < 3) throw v.bad('Title must be at least 3 characters');
  const durationMin = whole(pick('durationMin'), 'Time to finish (minutes)', 1, 240);
  const minSubmitMin = whole(pick('minSubmitMin'), 'Submit lock (minutes)', 0, 240);
  if (minSubmitMin >= durationMin) throw v.bad('The submit lock must be shorter than the time to finish');

  const opensAt = has('opensAt') ? time(body.opensAt, 'Opening time') : current.opensAt;
  const closesAt = has('closesAt') ? time(body.closesAt, 'Last date and time') : current.closesAt;
  if (opensAt && closesAt && closesAt <= opensAt) throw v.bad('The last date must be after the opening time');

  const visibility = pick('visibility');
  if (!['all', 'selected'].includes(visibility)) throw v.bad('Choose who takes the quiz');
  const perStudent = pick('questionsPerStudent');
  const proctored = pick('proctored');
  // A mode that Settings no longer offers may stay on an older quiz, but cannot be newly chosen.
  if (!PROCTOR_MODES.includes(proctored) || (has('proctored') && !options.proctorModes.includes(proctored))) throw v.bad('Choose a proctoring mode');
  const flag = (key, label) => v.bool(pick(key), label);
  if (has('proctorCustom') && body.proctorCustom !== null && options.allowCustom === false) {
    throw v.bad('Settings do not let a quiz have its own proctoring rules');
  }

  return {
    title,
    subject_id: v.id(pick('subjectId'), 'Subject'),
    duration_sec: durationMin * 60,
    min_submit_sec: minSubmitMin * 60,
    opens_at: opensAt,
    closes_at: closesAt,
    visibility,
    target_year: visibility === 'all' ? v.year(pick('targetYear')) : null,
    max_attempts: whole(pick('maxAttempts'), 'Attempts per student', 1, 10),
    questions_per_student: perStudent === null || perStudent === '' ? null : whole(perStudent, 'Questions per student', 1, 500),
    shuffle_questions: flag('shuffleQuestions', 'Shuffle questions') ? 1 : 0,
    shuffle_options: flag('shuffleOptions', 'Shuffle options') ? 1 : 0,
    allow_report: flag('allowReport', 'Report download') ? 1 : 0,
    show_leaderboard: flag('showLeaderboard', 'Quiz leaderboard') ? 1 : 0,
    proctored,
    // null means the mode's own defaults.
    proctor_custom: has('proctorCustom') ? readCustom(body.proctorCustom, proctored, options.proctorDefaults?.[proctored]) : current.proctorCustom ?? null,
    question_types: has('questionTypes') ? types(body.questionTypes, options.questionTypes) : current.questionTypes,
  };
}
