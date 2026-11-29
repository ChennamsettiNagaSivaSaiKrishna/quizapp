// Small pieces shared by the faculty's list and the team's own screens.
import { Check, Clock, OctagonAlert, SearchCheck } from 'lucide-react';

const dayText = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "3 Dec" from 2026-12-03. */
export const shortDay = (day) => dayText.format(new Date(`${day}T00:00:00Z`));
/** Whole days from one calendar day to another. */
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export const STATUS = { todo: 'To do', doing: 'Doing', review: 'In review', done: 'Done' };

export const Tag = ({ kind = '', icon: Icon, children }) => (
  <span className={`tm-tag ${kind}`}>{Icon && <Icon aria-hidden="true" />}{children}</span>
);

export function Bar({ done, total, label }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="tm-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <i style={{ width: `${percent}%` }} />
    </div>
  );
}

/** What needs a look, for a team or one member. */
export function Flags({ blocked, overdue, review, total, quietDays = null }) {
  const clear = !blocked && !overdue && !review && !quietDays;
  return (
    <div className="tm-flags">
      {blocked > 0 && <Tag kind="bad" icon={OctagonAlert}>{blocked} blocked</Tag>}
      {overdue > 0 && <Tag kind="warn" icon={Clock}>{overdue} overdue</Tag>}
      {review > 0 && <Tag kind="info" icon={SearchCheck}>{review} to review</Tag>}
      {quietDays > 0 && <Tag kind="warn" icon={Clock}>No update for {quietDays} days</Tag>}
      {clear && (total ? <Tag kind="good" icon={Check}>On track</Tag> : <Tag>No tasks yet</Tag>)}
    </div>
  );
}
