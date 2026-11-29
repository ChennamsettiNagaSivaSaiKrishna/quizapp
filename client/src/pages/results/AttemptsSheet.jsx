// Every eligible student with attempts used and allowed. Faculty give or take back extra attempts.
import { Check, ChevronLeft, ChevronRight, Minus, Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useDebounced, useToast } from '../../components/ui.jsx';

const Tick = ({ checked, onChange, label }) => (
  <label className="tick">
    <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} />
    <span className="box neu-in" aria-hidden="true"><Check /></span>
  </label>
);

export function AttemptsSheet({ quiz, onClose }) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const term = useDebounced(search.trim());
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const result = await api(`/quizzes/${quiz.id}/attempts?${new URLSearchParams({ page, ...(term && { search: term }) })}`);
      if (ticket === latest.current) setData(result);
    } catch (err) {
      if (ticket === latest.current) setError(err.message);
    }
  }, [quiz.id, page, term]);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (userIds, by) => {
    setBusy(true);
    setError('');
    try {
      const { changed } = await api(`/quizzes/${quiz.id}/grants`, { method: 'POST', body: { userIds, change: by } });
      if (!changed) setError(by === 1 ? 'No more extra attempts can be given.' : 'There is no unused extra attempt to remove.');
      else toast(`${by === 1 ? 'Gave' : 'Removed'} 1 attempt ${by === 1 ? 'to' : 'from'} ${plural(changed, 'student')}`);
      await load();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const toggle = (id) => setPicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const all = data?.ids ?? [];
  const allPicked = all.length > 0 && all.every((id) => picked.has(id));
  const first = data ? (data.page - 1) * data.limit + 1 : 0;

  return (
    <Sheet title="Attempts" onClose={onClose} className="mid" busy={busy}>
      <p className="eyebrow">{quiz.title}{data ? ` · the quiz gives each student ${data.quiz.maxAttempts}` : ''}</p>
      <span className="input-wrap neu-in fc-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Search by name or ID" placeholder="Search by name or ID" value={search} maxLength={80}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </span>
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <p className="muted" role="status">Loading…</p>}
      {data && !data.items.length && <p className="muted">{term ? 'Nobody matches that search.' : 'No students take this quiz.'}</p>}
      {data && data.items.length > 0 && (
        <>
          <label className="check">
            <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(all))} />
            Select all {all.length}
          </label>
          <ul className="fc-list">
            {data.items.map((person) => {
              const removable = person.extra > Math.max(0, person.used - data.quiz.maxAttempts);
              return (
                <li className="fc-row att" key={person.id}>
                  <Tick checked={picked.has(person.id)} onChange={() => toggle(person.id)} label={`Select ${person.name}`} />
                  <div>
                    <strong>{person.name}</strong>
                    <small>{person.regId}</small>
                  </div>
                  <div className="fc-step">
                    <button type="button" className="pick" aria-label={`Remove an attempt from ${person.name}`} disabled={busy || !removable} onClick={() => change([person.id], -1)}><Minus aria-hidden="true" /></button>
                    <span>{person.used} used of {person.allowed}</span>
                    <button type="button" className="pick" aria-label={`Give ${person.name} one more attempt`} disabled={busy} onClick={() => change([person.id], 1)}><Plus aria-hidden="true" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="fc-foot">
            <span>{first}–{first + data.items.length - 1} of {data.total}</span>
            <span className="pager">
              <button type="button" className="btn btn-soft btn-sm" aria-label="Previous page" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}><ChevronLeft aria-hidden="true" /></button>
              <button type="button" className="btn btn-soft btn-sm" aria-label="Next page" disabled={data.page * data.limit >= data.total} onClick={() => setPage(data.page + 1)}><ChevronRight aria-hidden="true" /></button>
            </span>
          </div>
        </>
      )}
      {picked.size > 0 && (
        <div className="sheet-foot actions fc-picked">
          <strong>{picked.size} selected</strong>
          <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => change([...picked], -1)}><Minus aria-hidden="true" />Remove 1</button>
          <button type="button" className="btn btn-primary btn-sm clay" disabled={busy} onClick={() => change([...picked], 1)}><Plus aria-hidden="true" />Give 1 more</button>
        </div>
      )}
    </Sheet>
  );
}
