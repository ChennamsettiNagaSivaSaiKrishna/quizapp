// Words and times for the student screens.
import { when } from '../quizzes/format.js';

/** m:ss, or h:mm:ss for long exams. */
export function clock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function duration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (!m) return `${s} s`;
  return s ? `${m} min ${s} s` : `${m} min`;
}

/** "Closes in 5 h" within two days, otherwise the date. */
function closes(value) {
  const left = new Date(value).getTime() - Date.now();
  if (left <= 0) return 'Closing now';
  if (left < 3_600_000) return `Closes in ${Math.max(1, Math.round(left / 60_000))} min`;
  if (left < 48 * 3_600_000) return `Closes in ${Math.floor(left / 3_600_000)} h`;
  return `Closes ${when(value)}`;
}

export function timeLine(quiz) {
  if (quiz.activeAttemptId) return `${clock(quiz.activeEndsInMs)} left on your attempt`;
  if (quiz.group === 'upcoming') return `Opens ${when(quiz.opensAt)}`;
  if (quiz.group === 'done') return `Submitted ${when(quiz.lastSubmittedAt)}`;
  if (quiz.group === 'missed') return quiz.closesAt ? `Closed ${when(quiz.closesAt)}` : 'Closed';
  return quiz.closesAt ? closes(quiz.closesAt) : 'Open until your faculty closes it';
}

export const HOW_IT_ENDED = {
  submitted: 'You submitted your quiz',
  time: 'Time ran out, so your answers were submitted',
  deadline: 'The quiz closed, so your answers were submitted',
  closed: 'Your faculty closed the quiz, so your answers were submitted',
  violations: 'Submitted automatically after 3 warnings',
};

export const REPORT_LATER = 'The report opens after your last attempt, or when the quiz closes.';
