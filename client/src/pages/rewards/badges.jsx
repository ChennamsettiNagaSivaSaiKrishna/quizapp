// What each badge looks like. Names, rules and counts all come from the server.
import { Award, Crown, Flame, Rocket, ShieldCheck, Star, Target, TrendingUp } from 'lucide-react';
import { plural } from '../../components/ui.jsx';

const ICONS = { starter: Rocket, ace: Star, perfect: Target, clean: ShieldCheck, streak: Flame, comeback: TrendingUp, topper: Crown };
const NAMES = { starter: 'Quiz Starter', ace: 'Quiz Ace', perfect: 'Perfect Score', clean: 'Clean Proctor', streak: 'Streak Keeper', comeback: 'Comeback Kid', topper: 'Class Topper' };
export const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Legendary'];

/** "Quiz Ace, Silver" */
export const badgeText = ({ id, tier }) => `${NAMES[id] ?? id}, ${TIERS[tier - 1] ?? ''}`;

export function Medal({ id, tier }) {
  const Icon = ICONS[id] ?? Award;
  return <span className={`rw-medal t${tier}`} aria-hidden="true"><Icon /></span>;
}

/** The badges someone chose to show beside their name. */
export function Pins({ badges }) {
  return (
    <span className="rw-pins">
      {badges.map((badge) => {
        const Icon = ICONS[badge.id] ?? Award;
        return <span key={badge.id} className={`rw-pin t${badge.tier}`} title={badgeText(badge)} role="img" aria-label={badgeText(badge)}><Icon aria-hidden="true" /></span>;
      })}
    </span>
  );
}

/** What earned this tier, for the unlock message. */
export function earnedBy(badge) {
  const need = badge.count;
  switch (badge.id) {
    case 'starter': return `You have finished ${plural(need, 'quiz', 'quizzes')}.`;
    case 'ace': return `You scored 85% or more on ${plural(need, 'quiz', 'quizzes')}.`;
    case 'perfect': return `You scored 100% on ${plural(need, 'quiz', 'quizzes')}.`;
    case 'clean': return `You finished ${plural(need, 'proctored quiz', 'proctored quizzes')} with no warnings.`;
    case 'streak': return `You came back ${plural(need, 'day')} in a row.`;
    case 'comeback': return `You improved on a retake in ${plural(need, 'quiz', 'quizzes')}.`;
    case 'topper': return `You came first in ${plural(need, 'closed quiz', 'closed quizzes')}.`;
    default: return badge.how;
  }
}
