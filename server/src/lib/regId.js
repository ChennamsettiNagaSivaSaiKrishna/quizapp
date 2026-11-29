/** Registration / employee ID: 4-24 of A-Z 0-9 - _ . Returns null when invalid. */
export function normaliseRegId(value) {
  if (typeof value !== 'string') return null;
  const id = value.trim().toUpperCase();
  return /^[A-Z0-9_-]{4,24}$/.test(id) ? id : null;
}
