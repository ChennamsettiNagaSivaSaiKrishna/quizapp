// The server clock is the only clock.
export const GRACE_MS = 5000;

export function statusOf(quiz, now) {
  if (quiz.status === 'draft') return 'draft';
  if (quiz.status === 'completed' || (quiz.closesAt && quiz.closesAt.getTime() <= now)) return 'closed';
  if (quiz.opensAt && quiz.opensAt.getTime() > now) return 'upcoming';
  return 'live';
}

const ownEnd = (attempt, quiz) => attempt.startedAt.getTime() + quiz.durationSec * 1000;

/** The attempt's time, cut short by the quiz's last date (or by the faculty closing it). */
export const deadlineOf = (attempt, quiz) =>
  Math.min(ownEnd(attempt, quiz), quiz.closesAt ? quiz.closesAt.getTime() : Infinity);

export function endReason(attempt, quiz) {
  if (!quiz.closesAt || quiz.closesAt.getTime() >= ownEnd(attempt, quiz)) return 'time';
  return quiz.status === 'completed' ? 'closed' : 'deadline';
}

export const unlockAt = (attempt, quiz) => attempt.startedAt.getTime() + quiz.minSubmitSec * 1000;
