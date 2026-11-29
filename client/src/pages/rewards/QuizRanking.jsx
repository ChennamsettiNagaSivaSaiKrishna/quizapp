// One closed quiz's ranking, in a side panel.
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { duration } from '../student/format.js';
import { RankRow } from './RankRow.jsx';
import { LoadMore, useRanked } from './useRanked.jsx';

const row = (item, key) => <RankRow key={key} row={item} detail={duration(item.timeSec)} points={`${item.score} / ${item.total}`} />;

export function QuizRanking({ quiz, onClose }) {
  const { data, error, more, hasMore } = useRanked(`/my-quizzes/${quiz.id}/ranking`);
  const listed = data?.items.some((item) => item.me);
  return (
    <Sheet title="Ranking" onClose={onClose}>
      <p className="eyebrow">{quiz.title}{data ? ` · ${plural(data.total, 'student')}` : ''}</p>
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && !data.total && <p className="ex-note">No one finished this quiz.</p>}
      {data && data.total > 0 && (
        <>
          <ul className="rw-list">
            {data.items.map((item, i) => row(item, i))}
            {!listed && data.me && row(data.me, 'me')}
          </ul>
          <LoadMore hasMore={hasMore} more={more} shown={data.items.length} />
        </>
      )}
    </Sheet>
  );
}
