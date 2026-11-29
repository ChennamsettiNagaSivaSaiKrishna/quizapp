// A new badge pops up once. Badges earned at the same moment are shown one after another.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { badgeText, earnedBy, Medal } from './badges.jsx';

export function Unlock({ badges, onSeen }) {
  const [at, setAt] = useState(0);
  const [closed, setClosed] = useState(false);
  const fresh = (badges ?? []).filter((badge) => badge.isNew);
  const badge = fresh[at];
  if (!badge || closed) return null;
  const last = at === fresh.length - 1;

  const finish = () => {
    setClosed(true);
    // If this fails the badge is simply announced again next time.
    api('/achievements/seen', { method: 'POST' }).catch(() => {});
    onSeen?.();
  };

  return (
    <Sheet title="A new badge" onClose={finish} center>
      <div className="rw-unlock" aria-live="polite">
        {/* The key replays the pop for each badge. */}
        <Medal key={badge.id} id={badge.id} tier={badge.tier} />
        <strong>{badgeText(badge)}</strong>
        <p className="ex-note">{earnedBy(badge)}</p>
        <button type="button" className="btn btn-primary btn-sm clay" onClick={last ? finish : () => setAt(at + 1)}>{last ? 'Nice' : 'Next'}</button>
      </div>
    </Sheet>
  );
}
