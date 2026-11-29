// Level, streak and rank. Used by Home, Achievements and the result screen.
import { plural } from '../../components/ui.jsx';

/** How far through the current level, as a bar. */
export function LevelBar({ data }) {
  const done = data.xp - data.from;
  const span = data.next - data.from;
  return (
    <div className="rw-bar" role="progressbar" aria-label={`Progress to level ${data.level + 1}`} aria-valuemin={0} aria-valuemax={span} aria-valuenow={done}>
      <i style={{ width: `${Math.min(100, (done / span) * 100)}%` }} />
    </div>
  );
}

const Stat = ({ label, children }) => <div className="rw-stat clay"><small>{label}</small>{children}</div>;

export function Stats({ data }) {
  const inYear = data.year !== null && data.year !== undefined;
  const { year: rank, section } = data.rank;
  return (
    <div className="rw-stats">
      <Stat label={`Level ${data.level}`}>
        <b>{data.xp.toLocaleString('en-IN')} <span>XP</span></b>
        <LevelBar data={data} />
        <small>{(data.next - data.xp).toLocaleString('en-IN')} XP to level {data.level + 1}</small>
      </Stat>
      <Stat label="Streak">
        <b>{data.streak.current} <span>{data.streak.current === 1 ? 'day' : 'days'}</span></b>
        <small>Best: {plural(data.streak.best, 'day')}</small>
      </Stat>
      <Stat label={inYear ? `Rank in year ${data.year}` : 'Rank'}>
        {rank ? <b>{rank} <span>of {data.ranked.year}</span></b> : <b>–</b>}
        <small>{!inYear ? 'Your year is not set yet' : !rank ? 'Earn points to be ranked' : section ? `${section} of ${data.ranked.section} in your section` : 'Among your year'}</small>
      </Stat>
    </div>
  );
}
