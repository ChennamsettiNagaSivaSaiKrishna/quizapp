// The XP ranking as a student sees it: their section or their year, with their own row kept on screen.
import { Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { RankRow } from './RankRow.jsx';
import { LoadMore, useRanked } from './useRanked.jsx';

const row = (item, key) => (
  <RankRow key={key} row={item} detail={`Level ${item.level}${item.me && item.anonymous ? ' · others see you as anonymous' : ''}`} points={`${item.xp.toLocaleString('en-IN')} XP`} />
);

export function Leaderboard() {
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
  const tabs = [...(mine?.section ? [['section', 'My section']] : []), ...(mine?.year ? [['year', 'My year']] : [])];

  return (
    <>
      <PageHeader eyebrow={data ? [data.scope === 'section' ? data.section : '', `${plural(data.total, 'student')} with points`].filter(Boolean).join(' · ') : 'Rankings'} title="Leaderboard" />
      {tabs.length ? (
        <div className="tabs neu-in" role="tablist" aria-label="Whose ranking">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={shown === id} onClick={() => setScope(id)}>{label}</button>
          ))}
        </div>
      ) : null}
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && !data.scope && <EmptyState icon={Trophy} title="You are not in a class yet">Rankings appear once your faculty sets your year.</EmptyState>}
      {data && data.scope && !data.total && <EmptyState icon={Trophy} title="No rankings yet">Earn points from quizzes to appear in your class ranking.</EmptyState>}
      {data && data.total > 0 && (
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
