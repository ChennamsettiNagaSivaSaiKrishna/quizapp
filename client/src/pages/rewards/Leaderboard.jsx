// The XP ranking as a student sees it: their section or their year, with their own row kept on screen.
// Teams are ranked the same two ways, by average XP for each member.
import { Trophy, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { RankRow } from './RankRow.jsx';
import { LoadMore, useRanked } from './useRanked.jsx';

const row = (item, key) => (
  <RankRow key={key} row={item} detail={`Level ${item.level} · ${plural(item.solved ?? 0, 'problem')} solved${item.me && item.anonymous ? ' · others see you as anonymous' : ''}`} points={`${item.xp.toLocaleString('en-IN')} XP`} />
);

const number = (value) => value.toLocaleString('en-IN');

function TeamBoard({ scope, data, error }) {
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>;
  if (!data.scope) return <EmptyState icon={Trophy} title="You are not in a class yet">Rankings appear once your faculty sets your year.</EmptyState>;
  if (!data.items.length) return <EmptyState icon={UsersRound} title="No team rankings yet">Teams appear here once their members earn points.</EmptyState>;
  return (
    <>
      <ul className="rw-list">
        {data.items.map((team) => (
          <li key={`${team.section} ${team.name}`} className={`rw-row rw-team${team.rank <= 3 ? ` p${team.rank}` : ''}${team.mine ? ' me' : ''}`} aria-current={team.mine ? 'true' : undefined}>
            <span className="no"><span className="sr-only">Place </span>{team.rank}</span>
            <span className="anon" aria-hidden="true"><UsersRound /></span>
            <div>
              <strong>{team.name}{team.mine ? ' (your team)' : ''}</strong>
              <small>{scope === 'year' ? `${team.section.split(' · ').pop()} · ` : ''}{plural(team.members, 'member')} · {number(team.total)} XP in all</small>
            </div>
            <span className="rw-xp">{number(team.average)} XP each</span>
          </li>
        ))}
      </ul>
      <p className="ex-note">Teams are ranked by average XP for each member, so a small team and a big team compete fairly.</p>
    </>
  );
}

export function Leaderboard() {
  const [of, setOf] = useState('students');
  // Until a tab is chosen the server gives the narrowest ranking the student is in.
  const [scope, setScope] = useState(null);
  const { data, error, more, hasMore } = useRanked(`/leaderboard?scope=${scope ?? 'section'}`);
  const listed = data?.items.some((item) => item.me);
  // Kept while another tab loads, so the tabs do not disappear.
  const [mine, setMine] = useState(null);
  useEffect(() => {
    if (data) setMine({ section: data.section, year: data.year });
  }, [data]);
  const shown = scope ?? data?.scope;
  const [teams, setTeams] = useState(null); // { scope, data, error }
  useEffect(() => {
    if (of !== 'teams') return undefined;
    let current = true;
    setTeams(null);
    api(`/leaderboard/teams?scope=${shown ?? 'section'}`)
      .then((next) => current && setTeams({ scope: next.scope, data: next }))
      .catch((err) => current && setTeams({ error: err.message }));
    return () => {
      current = false;
    };
  }, [of, shown]);
  const top = teams?.data?.items[0];
  const eyebrow = of === 'teams'
    ? [teams?.data?.scope === 'section' ? teams.data.section : teams?.data?.year ? `Year ${teams.data.year}` : '', top ? `top team: ${top.name}` : ''].filter(Boolean).join(' · ') || 'Rankings'
    : data ? [data.scope === 'section' ? data.section : '', `${plural(data.total, 'student')} with points`].filter(Boolean).join(' · ') : 'Rankings';
  const tabs = [...(mine?.section ? [['section', 'My section']] : []), ...(mine?.year ? [['year', 'My year']] : [])];

  return (
    <>
      <PageHeader eyebrow={eyebrow} title="Leaderboard" />
      <div className="tabs neu-in" role="tablist" aria-label="What is ranked">
        {[['students', 'Students'], ['teams', 'Teams']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={of === id} onClick={() => setOf(id)}>{label}</button>
        ))}
      </div>
      {tabs.length ? (
        <div className="tabs neu-in" role="tablist" aria-label="Whose ranking">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={shown === id} onClick={() => setScope(id)}>{label}</button>
          ))}
        </div>
      ) : null}
      {of === 'teams' && <TeamBoard scope={teams?.scope} data={teams?.data} error={teams?.error} />}
      {of === 'students' && <ErrorNote>{error}</ErrorNote>}
      {of === 'students' && !data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {of === 'students' && data && !data.scope && <EmptyState icon={Trophy} title="You are not in a class yet">Rankings appear once your faculty sets your year.</EmptyState>}
      {of === 'students' && data && data.scope && !data.total && <EmptyState icon={Trophy} title="No rankings yet">Earn points from quizzes to appear in your class ranking.</EmptyState>}
      {of === 'students' && data && data.total > 0 && (
        <>
          <ul className="rw-list">
            {data.items.map((item, i) => row(item, i))}
            {/* Further down than what is loaded, or not ranked yet. */}
            {!listed && row(data.me, 'me')}
          </ul>
          <LoadMore hasMore={hasMore} more={more} shown={data.items.length} />
          <p className="ex-note">You can hide your name in My profile.</p>
        </>
      )}
    </>
  );
}
