import { HttpError } from './httpError.js';
import { normaliseRegId } from './regId.js';

export const bad = (message) => new HttpError(400, 'invalid', message);
const CONTROL = /[\u0000-\u001f\u007f]/;

const blank = (value) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

/** Trimmed single-line text. Returns null when blank and not required. */
export function text(value, label, { max = 120, required = true } = {}) {
  if (blank(value)) {
    if (required) throw bad(`${label} is required`);
    return null;
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw bad(`${label} is not valid`);
  const clean = String(value).trim().replace(/\s+/g, ' ');
  if (clean.length > max) throw bad(`${label} is longer than ${max} characters`);
  if (CONTROL.test(clean)) throw bad(`${label} has characters that are not allowed`);
  return clean;
}

export function regId(value) {
  const id = normaliseRegId(typeof value === 'number' ? String(value) : value);
  if (!id) throw bad('ID must be 4 to 24 characters: letters, numbers, - or _');
  return id;
}

export function year(value) {
  if (blank(value)) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 6) throw bad('Year must be a number from 1 to 6');
  return number;
}

export function email(value) {
  const clean = text(value, 'Email', { max: 190, required: false });
  if (clean === null) return null;
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(clean)) throw bad('Email is not a valid address');
  return clean.toLowerCase();
}

export function phone(value) {
  const clean = text(value, 'Phone', { max: 24, required: false });
  if (clean === null) return null;
  const compact = clean.replace(/[\s().-]/g, '');
  if (!/^\+?[0-9]{7,15}$/.test(compact)) throw bad('Phone must be 7 to 15 digits');
  return compact;
}

export function id(value, label = 'Record') {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0 || number > 4294967295) throw bad(`${label} is not valid`);
  return number;
}

export const optionalId = (value, label) => (blank(value) ? null : id(value, label));

export function idList(value, { max = 2000 } = {}) {
  if (!Array.isArray(value) || value.length === 0) throw bad('Select at least one account');
  if (value.length > max) throw bad(`Select at most ${max} at a time`);
  return [...new Set(value.map((item) => id(item)))];
}

export function bool(value, label) {
  if (typeof value !== 'boolean') throw bad(`${label} must be true or false`);
  return value;
}
