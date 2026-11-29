// The side panel behind the three head counts: who is taking it, the ranking, and who has not started.
import { ChevronLeft, ChevronRight, Filter, Medal, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { sectionChoices, useSections } from '../classes/sections.js';
import { clock, duration } from '../student/format.js';
import { MEDALS } from './format.js';

const Warnings = ({ count }) => (count ? <span className="fc-mark">{plural(count, 'warning')}</span> : null);
const Initial = ({ name }) => <span className="fc-rank neu-in" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>;

function Submitted({ person }) {
  const medal = MEDALS[person.rank - 1];
  const medalName = medal && `${medal[0].toUpperCase()}${medal.slice(1)}`;
  return (
    <li className={`fc-row${medal ? ` medal ${medal}` : ''}`}>
      <span className="fc-rank">
        {medal ? <><Medal aria-hidden="true" /><span className="sr-only">Rank {person.rank}</span></> : <><span className="sr-only">Rank </span>{person.rank}</>}
      </span>
      <div>
        <strong>{person.name}</strong>
        <small>{[medalName, person.regId, person.warnings ? plural(person.warnings, 'warning') : '', person.used > 1 ? `${person.used} attempts` : ''].filter(Boolean).join(' · ')}</small>
      </div>
      <div className="fc-end">
        <b>{person.score} / {person.total}</b>
        <small>{duration(person.timeSec)}</small>
      </div>
    </li>
  );
}

function Taking({ person }) {
  return (
    <li className="fc-row">
      <Initial name={person.name} />
      <div>
        <strong>{person.name}</strong>
        <small>{person.regId} · {clock(person.remainingMs)} left </small>
        <Warnings count={person.warnings} />
      </div>
      <div className="fc-end">
        <small>{person.answered} of {person.asked} answered</small>
        <div className="fc-bar" aria-hidden="true"><i style={{ width: `${person.asked ? (person.answered / person.asked) * 100 : 0}%` }} /></div>
      </div>
    </li>
  );
}

function NotStarted({ person, closed }) {
  return (
    <li className="fc-row">
      <Initial name={person.name} />
      <div>
        <strong>{person.name}</strong>
        <small>{person.regId}{person.year ? ` · Year ${person.year}` : ''}</small>
      </div>
      <div className="fc-end">
        {person.left ? <span className="fc-mark">Started, left</span> : <small>{closed ? 'Missed' : 'Not started'}</small>}
      </div>
    </li>
  );
}

const ROWS = { taking: Taking, submitted: Submitted, notStarted: NotStarted };

export function PeoplePanel({ quiz, start, onClose }) {
  const [group, setGroup] = useState(start);
  const [search, setSearch] = useState('');
  const [section, setSection] = useState('');
  const sections = useSections();
  const choices = sectionChoices(sections, quiz.targetYear);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const term = useDebounced(search.trim());
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const result = await api(`/quizzes/${quiz.id}/people?${new URLSearchParams({ group, page, ...(term && { search: term }), ...(section && { section }) })}`);
      if (ticket !== latest.current) return; // a newer request has already been made
      setData(result);
      setError('');
    } catch (err) {
      if (ticket === latest.current) setError(err.message);
    }
  }, [quiz.id, group, page, term, section]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const closed = data?.counts.closed ?? quiz.status === 'closed';
  const labels = { taking: 'Taking now', submitted: 'Submitted', notStarted: closed ? 'Missed' : 'Not started' };
  const empty = term ? 'Nobody matches that search.'
    : { taking: 'No one is taking it right now.', submitted: 'No submissions yet.', notStarted: 'Everyone has started.' }[group];
  const shown = data?.group === group ? data : null;
  const none = section ? 'Nobody in this section.' : empty;
  const Row = ROWS[group];
  const first = shown ? (shown.page - 1) * shown.limit + 1 : 0;

  return (
    <Sheet title={quiz.title} onClose={onClose} className="mid">
      <div className="tabs neu-in fc-tabs" role="tablist" aria-label="Group">
        {Object.entries(labels).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={group === id} onClick={() => { setGroup(id); setPage(1); }}>
            {label}<b>{data?.counts[id] ?? ''}</b>
          </button>
        ))}
      </div>
      <span className="input-wrap neu-in fc-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Search by name or ID" placeholder="Search by name or ID" value={search} maxLength={80}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </span>
      {choices.length > 0 && (
        <span className="input-wrap neu-in fc-search">
          <Filter aria-hidden="true" />
          <select aria-label="Section" value={section} onChange={(e) => { setSection(e.target.value); setPage(1); }}>
            <option value="">Every section</option>
            {choices.map((item) => <option key={item.id} value={item.id}>{item.text}</option>)}
          </select>
        </span>
      )}
      <ErrorNote>{error}</ErrorNote>
      {!shown && !error && <p className="muted" role="status">Loading…</p>}
      {shown && !shown.items.length && <p className="muted">{none}</p>}
      {shown && shown.items.length > 0 && (
        <>
          <ul className="fc-list">
            {shown.items.map((person) => <Row key={person.id} person={person} closed={closed} />)}
          </ul>
          <div className="fc-foot">
            <span>{first}–{first + shown.items.length - 1} of {shown.total}</span>
            <span className="pager">
              <button type="button" className="btn btn-soft btn-sm" aria-label="Previous page" disabled={shown.page <= 1} onClick={() => setPage(shown.page - 1)}><ChevronLeft aria-hidden="true" /></button>
              <button type="button" className="btn btn-soft btn-sm" aria-label="Next page" disabled={shown.page * shown.limit >= shown.total} onClick={() => setPage(shown.page + 1)}><ChevronRight aria-hidden="true" /></button>
            </span>
          </div>
        </>
      )}
    </Sheet>
  );
}
