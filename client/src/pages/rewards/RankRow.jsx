// One line of a ranking. An anonymous student arrives from the server with nothing to show but a place.
import { UserRound } from 'lucide-react';
import { UserAvatar } from '../../avatar/Avatar.jsx';
import { Pins } from './badges.jsx';

export function RankRow({ row, name, detail, points, medals = true }) {
  const masked = row.name === null;
  return (
    <li className={`rw-row${medals && row.rank && row.rank <= 3 ? ` p${row.rank}` : ''}${row.me ? ' me' : ''}`} aria-current={row.me ? 'true' : undefined}>
      <span className="no"><span className="sr-only">Place </span>{row.rank ?? '–'}</span>
      {masked ? <span className="anon" aria-hidden="true"><UserRound /></span> : <UserAvatar user={row} />}
      <div>
        <strong>{masked ? 'Anonymous student' : name ?? row.name}{row.me ? ' (you)' : ''}</strong>
        <small>{detail}</small>
      </div>
      <Pins badges={row.badges} />
      <span className="rw-xp">{points}</span>
    </li>
  );
}
