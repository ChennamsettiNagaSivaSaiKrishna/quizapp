const timeOnly = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const dayShort = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const dayYear = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** "today, 11:30 am" or "Mon, 30 Nov, 4:00 pm". */
export function when(value) {
  if (!value) return '';
  const date = new Date(value);
  const now = new Date();
  const day = date.toDateString() === now.toDateString() ? 'today' : (date.getFullYear() === now.getFullYear() ? dayShort : dayYear).format(date);
  return `${day}, ${timeOnly.format(date)}`;
}

/** For <input type="datetime-local">, in this device's time zone. */
export function toLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

export const STATUS_TEXT = { live: 'Live', upcoming: 'Upcoming', draft: 'Draft', closed: 'Closed' };
export const TYPE_TEXT = { mcq: 'Multiple choice', tf: 'True / False', typed: 'Typed answer' };
export const PROCTOR_TEXT = { off: 'No proctoring', warnings: 'Warnings only', full: 'Full proctoring' };

export function whenLine(quiz) {
  if (quiz.status === 'draft') return 'Not published';
  if (quiz.status === 'upcoming') return `Opens ${when(quiz.opensAt)}`;
  if (quiz.status === 'closed') return quiz.closesAt ? `Closed ${when(quiz.closesAt)}` : 'Closed';
  return quiz.closesAt ? `Closes ${when(quiz.closesAt)}` : 'Open until you close it';
}

export function audienceText(quiz) {
  if (quiz.visibility === 'selected') return `${quiz.audienceCount} chosen`;
  const year = quiz.targetYear ? `Year ${quiz.targetYear}` : 'All students';
  const sections = quiz.bySection ? ` (${quiz.sectionNames ?? 'no section'})` : '';
  return `${year}${sections} · ${quiz.audienceCount}`;
}
