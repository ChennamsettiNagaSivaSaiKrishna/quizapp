// One line of a ranking. An anonymous student arrives from the server with nothing to show but a place.
import { UserRound } from 'lucide-react';
import { pressMain } from '../../lib/pressMain.js';
import { UserAvatar } from '../../avatar/Avatar.jsx';
import { Pins } from './badges.jsx';

/** `onOpen`, for faculty, makes the whole row open the student's profile. */
export function RankRow({ row, name, detail, points, medals = true, onOpen }) {
  const masked = row.name === null;
  const label = <>{masked ? 'Anonymous student' : name ?? row.name}{row.me ? ' (you)' : ''}</>;
  return (
    <li className={`rw-row${medals && row.rank && row.rank <= 3 ? ` p${row.rank}` : ''}${row.me ? ' me' : ''}${onOpen ? ' rw-open' : ''}`} aria-current={row.me ? 'true' : undefined}
      {...(onOpen ? { 'data-tap': true, onClick: pressMain } : {})}>
      <span className="no"><span className="sr-only">Place </span>{row.rank ?? '–'}</span>
      {masked ? <span className="anon" aria-hidden="true"><UserRound /></span> : <UserAvatar user={row} />}
      <div>
        <strong>{onOpen ? <button type="button" data-main onClick={onOpen} aria-label={`Open the profile of ${row.name}`}>{label}</button> : label}</strong>
        <small>{detail}</small>
      </div>
      <Pins badges={row.badges} />
      <span className="rw-xp">{points}</span>
    </li>
  );
}
