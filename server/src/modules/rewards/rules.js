// Levels, streaks and badges, worked out from plain numbers. Nothing here touches the database.

export const levelStart = (level) => 50 * level * (level - 1);

/** Level n starts at 50·n·(n−1) XP, so level 1 starts at nothing and level 2 at 100. */
export function levelOf(xp) {
  const level = Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * xp) / 50)) / 2));
  return { level, from: levelStart(level), next: levelStart(level + 1) };
}

/**
 * Ranks teams by average XP for each member, so size does not decide. Teams with no XP are left out and
 * equal averages share a place. Averages are compared without rounding.
 */
export function rankTeams(teams) {
  // Above zero when b has the higher average.
  const gap = (a, b) => b.total * a.members - a.total * b.members;
  const sorted = teams.filter((team) => team.total > 0).sort((a, b) => gap(a, b) || a.name.localeCompare(b.name));
  let rank = 0;
  return sorted.map((team, i) => {
    if (!i || gap(sorted[i - 1], team) !== 0) rank = i + 1;
    return { ...team, rank };
  });
}

/* ---------- Days and streaks ---------- */
const DAY_MS = 86_400_000;
const formatters = new Map();

/** The calendar day at the college, as YYYY-MM-DD. */
export function dayOf(moment, timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  }
  return formatters.get(timeZone).format(moment);
}

export const addDays = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);

/** `days` are the days the student was here. A streak is still alive on the morning after its last day. */
export function streaks(days, today) {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const day of sorted) {
    run = previous && addDays(previous, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  const current = previous === today || previous === addDays(today, -1) ? run : 0;
  return { current, best };
}

/* ---------- Badges ---------- */
export const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Legendary'];
export const MAX_SHOWN = 5;
export const ACE_PERCENT = 85;
export const PERFECT_QUESTIONS = 5;
export const COMEBACK_POINTS = 20;
export const TOPPER_TAKERS = 5;

/** `steps` are the counts needed for Bronze up to Legendary. */
export const BADGES = [
  { id: 'starter', name: 'Quiz Starter', how: 'Finish quizzes', unit: 'quiz', steps: [1, 5, 15, 30, 60] },
  { id: 'ace', name: 'Quiz Ace', how: `Score ${ACE_PERCENT}% or more`, unit: 'quiz', steps: [1, 3, 8, 15, 30] },
  { id: 'perfect', name: 'Perfect Score', how: `Score 100% on ${PERFECT_QUESTIONS} or more questions`, unit: 'quiz', steps: [1, 3, 6, 12, 25] },
  { id: 'clean', name: 'Clean Proctor', how: 'Finish a proctored quiz with no warnings', unit: 'quiz', steps: [1, 3, 8, 15, 30] },
  { id: 'streak', name: 'Streak Keeper', how: 'Sign in day after day', unit: 'day', steps: [3, 7, 14, 30, 100] },
  { id: 'comeback', name: 'Comeback Kid', how: `Improve by ${COMEBACK_POINTS} points on a retake`, unit: 'quiz', steps: [1, 2, 4, 8, 15] },
  { id: 'topper', name: 'Class Topper', how: `Come first in a closed quiz taken by ${TOPPER_TAKERS} or more`, unit: 'quiz', steps: [1, 3, 5, 10, 20] },
];

export const tierFor = (steps, count) => steps.filter((step) => count >= step).length;

const percent = (attempt) => (attempt.total ? (attempt.score / attempt.total) * 100 : 0);

/**
 * How far a student is on each badge. `attempts` are their submitted attempts,
 * in order within each quiz; `topped` is how many closed quizzes they came first in.
 */
export function badgeCounts({ attempts, bestStreak, topped }) {
  const sets = { starter: new Set(), ace: new Set(), perfect: new Set(), clean: new Set(), comeback: new Set() };
  const before = new Map();
  for (const attempt of attempts) {
    const score = percent(attempt);
    sets.starter.add(attempt.quizId);
    if (score >= ACE_PERCENT) sets.ace.add(attempt.quizId);
    if (attempt.total >= PERFECT_QUESTIONS && attempt.score === attempt.total) sets.perfect.add(attempt.quizId);
    // Only a paper the student handed in themselves, with the camera and screen rules unbroken.
    if (attempt.proctored !== 'off' && !attempt.violations && attempt.reason === 'submitted') sets.clean.add(attempt.quizId);
    if (before.has(attempt.quizId) && score - before.get(attempt.quizId) >= COMEBACK_POINTS) sets.comeback.add(attempt.quizId);
    before.set(attempt.quizId, Math.max(score, before.get(attempt.quizId) ?? 0));
  }
  return {
    ...Object.fromEntries(Object.entries(sets).map(([id, set]) => [id, set.size])),
    streak: bestStreak,
    topper: topped,
  };
}
