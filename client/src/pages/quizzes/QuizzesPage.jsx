import { ChevronLeft, ChevronRight, ListChecks, Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { QuizCard } from './QuizCard.jsx';
import { useQuizActions } from './useQuizActions.jsx';

const SIZE = 12;
const CHIPS = [['', 'All', 'all'], ['live', 'Live', 'live'], ['draft', 'Drafts', 'draft'], ['upcoming', 'Upcoming', 'upcoming'], ['closed', 'Closed', 'closed']];
const SORTS = [
  ['recent', 'Recently created'], ['oldest', 'Oldest first'], ['closing', 'Closing soonest'], ['closed', 'Recently closed'], ['az', 'Title A–Z'],
  ['za', 'Title Z–A'], ['most', 'Most submitted'], ['fewest', 'Fewest submitted'], ['taking', 'Taking now'],
];

export function QuizzesPage() {
  const [tab, setTab] = useState('active');
  const [search, setSearch] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [mine, setMine] = useState('');
  const [sort, setSort] = useState('recent');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [error, setError] = useState('');
  const term = useDebounced(search.trim());

  const query = new URLSearchParams({ tab, sort, page, limit: SIZE, ...(term && { search: term }), ...(subjectId && { subjectId }), ...(mine && { mine }), ...(status && { status }) }).toString();

  const load = useCallback(async () => {
    try {
      const result = await api(`/quizzes?${query}`);
      if (!result.items.length && page > 1) return setPage(page - 1);
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message);
    }
    return undefined;
  }, [query, page]);

  useEffect(() => {
    load();
  }, [load]);
  // Head counts change while a quiz is open.
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);
  const { actions, element, dialog } = useQuizActions({ reload: load, setError });
  // The wizard can add a subject, so the filter is read again after a dialog closes.
  useEffect(() => {
    api('/subjects').then((result) => setSubjects(result.items)).catch(() => {});
  }, [dialog]);

  const filter = (set) => (value) => {
    set(value);
    setPage(1);
  };

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const filtering = term || subjectId || mine || status;

  return (
    <>
      <PageHeader
        eyebrow={data ? plural(data.counts.all, tab === 'deleted' ? 'deleted quiz' : 'quiz', tab === 'deleted' ? 'deleted quizzes' : 'quizzes') : 'Your quizzes'}
        title="Quizzes"
        action={<button type="button" className="btn btn-primary clay" onClick={actions.create}><Plus aria-hidden="true" />New quiz</button>}
      />
      <div className="tabs neu-in" role="tablist" aria-label="Quizzes or deleted">
        {[['active', 'Quizzes'], ['deleted', 'Deleted']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setStatus(''); setPage(1); setData(null); }}>{label}</button>
        ))}
      </div>
      <div className="toolbar quiz-filters">
        <span className="input-wrap neu-in search">
          <Search aria-hidden="true" />
          <input type="search" aria-label="Search by title" placeholder="Search by title" value={search} onChange={(e) => filter(setSearch)(e.target.value)} maxLength={80} />
        </span>
        <span className="input-wrap neu-in select">
          <select aria-label="Subject" value={subjectId} onChange={(e) => filter(setSubjectId)(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </span>
        <span className="input-wrap neu-in select">
          <select aria-label="Owner" value={mine} onChange={(e) => filter(setMine)(e.target.value)}>
            <option value="">All quizzes</option>
            <option value="1">My quizzes</option>
          </select>
        </span>
        <span className="input-wrap neu-in select">
          <select aria-label="Sort" value={sort} onChange={(e) => filter(setSort)(e.target.value)}>
            {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </span>
      </div>
      {tab === 'active' && (
        <div className="chips-row" role="group" aria-label="Status">
          {CHIPS.map(([value, label, key]) => (
            <button key={label} type="button" className="fchip" aria-pressed={status === value} onClick={() => filter(setStatus)(value)}>
              {label}<b>{data?.counts[key] ?? 0}</b>
            </button>
          ))}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>

      {data && !items.length && (
        <EmptyState icon={ListChecks} title={filtering ? 'Nothing matches' : tab === 'deleted' ? 'Nothing deleted' : 'No quizzes yet'}>
          {filtering ? 'Try another search or filter.' : tab === 'deleted' ? 'Quizzes you delete wait here until you restore or erase them.' : 'Create your first quiz, add questions and publish it to your students.'}
        </EmptyState>
      )}
      <div className="qgrid">
        {items.map((quiz) => <QuizCard key={quiz.id} quiz={quiz} actions={actions} />)}
      </div>
      {total > SIZE && (
        <div className="list-foot">
          <span>{(page - 1) * SIZE + 1}–{Math.min(page * SIZE, total)} of {total}</span>
          <span className="pager">
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft aria-hidden="true" /></button>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setPage(page + 1)} disabled={page * SIZE >= total} aria-label="Next page"><ChevronRight aria-hidden="true" /></button>
          </span>
        </div>
      )}

      {element}
    </>
  );
}
