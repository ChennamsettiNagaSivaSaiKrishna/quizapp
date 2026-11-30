// The Screenshots tab, for faculty (everyone) and team leads (their own team), and faculty's Late work
// tab. Faculty confirm and give the XP; a lead only looks first at problems a lead assigned. The server
// decides who may do what; the filters narrow the lists on the server too.
import { CalendarClock, Check, ChevronLeft, ChevronRight, ExternalLink, ImageOff, Send, TriangleAlert, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { API, api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural, useToast } from '../../components/ui.jsx';
import { when } from '../quizzes/format.js';
import { shortDay, Tag } from '../teams/parts.jsx';
import { ExtendSheet } from './ExtendSheet.jsx';
import { GROUPS, groupRows } from './groups.js';
import { ProblemSheet } from './ProblemSheets.jsx';
import { TopicFold } from './TopicFold.jsx';

const FACULTY_VIEWS = [['waiting', 'Waiting for you'], ['leads', 'With team leads'], ['confirmed', 'Confirmed'], ['rejected', 'Sent back']];
const LEAD_VIEWS = [['waiting', 'Waiting for you'], ['faculty', 'With faculty'], ['confirmed', 'Confirmed'], ['rejected', 'Sent back']];
const EMPTY = {
  waiting: 'Nothing to check.', leads: 'Nothing is waiting with a team lead.', faculty: 'Nothing is waiting with your faculty.',
  confirmed: 'Nothing confirmed yet.', rejected: 'Nothing sent back.',
};
const LATE_VIEWS = [['waiting', 'Waiting for you'], ['confirmed', 'Approved'], ['rejected', 'Sent back']];
const LATE_EMPTY = { waiting: 'No late work to approve.', confirmed: 'No late work approved yet.', rejected: 'No late work sent back.' };
const NO_FILTER = { q: '', topic: '', team: '', days: '', same: false };
const REASONS = ['The output is not in the screenshot', 'This is a different problem', 'The code is cut off', 'The screenshot is hard to read', 'Some tests fail'];
const keyOf = (row) => `${row.problemId}-${row.userId}`;

function Decide({ row, xp, faculty, late, again = false, busy, onConfirm, onBack }) {
  return (
    <>
      <div className="tm-actions">
        {faculty
          ? <button type="button" className="btn btn-primary btn-sm clay" onClick={onConfirm} disabled={busy} aria-label={`${late ? 'Approve' : 'Confirm'} ${row.title} for ${row.name}`}><Check aria-hidden="true" />{late ? 'Approve' : 'Confirm'} +{xp} XP</button>
          : <button type="button" className="btn btn-primary btn-sm clay" onClick={onConfirm} disabled={busy} aria-label={`Send ${row.title} for ${row.name} to faculty`}><Check aria-hidden="true" />Send to faculty</button>}
        {!again && <button type="button" className="btn btn-soft btn-sm" onClick={onBack} disabled={busy} aria-label={`Send back ${row.title} for ${row.name}`}><Undo2 aria-hidden="true" />Send back</button>}
      </div>
      {!faculty && <p className="ex-note">Your faculty confirms it and gives the XP.</p>}
    </>
  );
}

/** The problem as the student was given it, to read beside their screenshots. */
function ProblemText({ row }) {
  return (
    <div className="tm-box cd-problem-text">
      <strong>{row.title}</strong>
      <small>{[row.written ? 'Your faculty’s problem' : row.platform, row.topic, row.due ? `Deadline ${shortDay(row.due)}` : ''].filter(Boolean).join(' · ')}</small>
      {row.description ? <p>{row.description}</p> : <p className="ex-note">No description. The problem is on {row.platform}.</p>}
      {row.url && <a className="cd-proof" href={row.url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Open the problem</a>}
    </div>
  );
}

/** One student's screenshots beside the problem. ← → move between students; C confirms and B sends back. */
function Viewer({ row, base, place, onMove, onConfirm, onBack, onClose, children }) {
  const [at, setAt] = useState(0);
  const [zoom, setZoom] = useState(false);
  const shot = Math.min(at, row.shots.length - 1);
  const source = `${base}/${row.shots[shot]}`;
  const rowKey = keyOf(row);

  useEffect(() => {
    setAt(0);
    setZoom(false);
  }, [rowKey]);

  useEffect(() => {
    const press = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.('input, textarea, select')) return;
      const key = event.key.toLowerCase();
      if (key === 'arrowleft' && place.previous) onMove(place.previous);
      else if (key === 'arrowright' && place.next) onMove(place.next);
      else if (key === 'c' && onConfirm) onConfirm();
      else if (key === 'b' && onBack) onBack();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [place, onMove, onConfirm, onBack]);

  return (
    <Sheet title={`${row.name} · ${row.title}`} onClose={onClose} wide>
      <div className="cd-view">
        <div className="cd-view-pic">
          {row.shots.length > 0 ? (
            <>
              <div className={`cd-zoom${zoom ? ' on' : ''}`}>
                <img className="cd-big" src={source} alt={`Screenshot ${shot + 1} from ${row.name}`} />
              </div>
              <div className="tm-actions">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setZoom(!zoom)} aria-pressed={zoom}>
                  {zoom ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}{zoom ? 'Fit' : 'Zoom'}
                </button>
                <a className="btn btn-soft btn-sm" href={source} target="_blank" rel="noopener noreferrer">Full size</a>
                {row.shots.length > 1 && (
                  <>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => setAt(shot - 1)} disabled={shot === 0} aria-label="Previous screenshot"><ChevronLeft aria-hidden="true" /></button>
                    <span className="cd-note">{shot + 1} of {row.shots.length}</span>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => setAt(shot + 1)} disabled={shot === row.shots.length - 1} aria-label="Next screenshot"><ChevronRight aria-hidden="true" /></button>
                  </>
                )}
              </div>
            </>
          ) : (
            <p className="cd-nopic"><ImageOff aria-hidden="true" />{row.deleted ? 'Screenshots deleted 30 days after the decision' : row.auto ? 'Solved on Codeforces' : 'No screenshot'}</p>
          )}
          {row.note && <p className="cd-note">Note: {row.note}</p>}
          {row.same.length > 0 && <div className="tm-flags"><Tag kind="bad" icon={TriangleAlert}>Same file as {row.same.join(', ')}</Tag></div>}
          {children}
        </div>
        <ProblemText row={row} />
      </div>
      <div className="cd-steps">
        <button type="button" className="btn btn-soft btn-sm" onClick={() => onMove(place.previous)} disabled={!place.previous}><ChevronLeft aria-hidden="true" />Previous student</button>
        <span className="cd-note">{place.at} of {place.of}</span>
        <button type="button" className="btn btn-soft btn-sm" onClick={() => onMove(place.next)} disabled={!place.next}>Next student<ChevronRight aria-hidden="true" /></button>
      </div>
      <p className="ex-note cd-keys">Keys: <kbd>←</kbd> <kbd>→</kbd> student{onConfirm ? <>, <kbd>C</kbd> confirm, <kbd>B</kbd> send back</> : null}</p>
    </Sheet>
  );
}

function SendBack({ row, onClose, onSend }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (event) => {
    event.preventDefault();
    if (!reason.trim()) return setError('Give a short reason');
    setBusy(true);
    setError('');
    const problem = await onSend(reason);
    if (problem) {
      setError(problem);
      setBusy(false);
    }
    return undefined;
  };
  return (
    <Sheet title="Send back" onClose={onClose} busy={busy}>
      <form className="form" onSubmit={send} noValidate>
        <p className="cd-note">{row.name} · {row.title}</p>
        <div className="chips-row cd-wrap" role="group" aria-label="Common reasons">
          {REASONS.map((text) => <button key={text} type="button" className="fchip" aria-pressed={reason === text} onClick={() => setReason(text)}>{text}</button>)}
        </div>
        <Field label="What is wrong"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus /></Field>
        <p className="ex-note">The student sees this and can send new screenshots.</p>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Send aria-hidden="true" />Send back</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

/** Search, narrowing and grouping. Narrowing is folded away on small screens. */
function Filters({ data, filter, onFilter, group, onGroup, faculty }) {
  const [q, setQ] = useState(filter.q);
  const [wide] = useState(() => window.matchMedia?.('(min-width: 700px)').matches ?? true);
  const set = (part) => onFilter({ ...filter, ...part });

  useEffect(() => {
    // Asks the server once typing pauses.
    const timer = setTimeout(() => q !== filter.q && onFilter({ ...filter, q }), 300);
    return () => clearTimeout(timer);
  }, [q, filter, onFilter]);

  const narrowed = ['topic', 'team', 'days', 'same'].filter((k) => filter[k]).length;
  return (
    <div className="tm-box cd-filters">
      <Field label="Search"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Student name, reg ID or problem" maxLength={80} /></Field>
      <details open={wide || narrowed > 0}>
        <summary>More filters{narrowed ? ` · ${narrowed} on` : ''}</summary>
        <div className="cd-filter-row">
          <Field label="Topic">
            <select value={filter.topic} onChange={(e) => set({ topic: e.target.value })}>
              <option value="">All topics</option>
              {data?.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              <option value="0">No topic</option>
            </select>
          </Field>
          {faculty && data?.teams.length > 0 && (
            <Field label="Team">
              <select value={filter.team} onChange={(e) => set({ team: e.target.value })}>
                <option value="">All teams</option>
                {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Sent">
            <select value={filter.days} onChange={(e) => set({ days: e.target.value })}>
              <option value="">Any time</option>
              <option value="1">Last 24 hours</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </select>
          </Field>
          <label className="check"><input type="checkbox" checked={filter.same} onChange={(e) => set({ same: e.target.checked })} />Same file only</label>
        </div>
      </details>
      <div className="chips-row cd-wrap" role="group" aria-label="Group by">
        <span className="cd-label">Group by</span>
        {GROUPS.filter(([id]) => faculty || id !== 'team').map(([id, label]) => (
          <button key={id} type="button" className="fchip" aria-pressed={group === id} onClick={() => onGroup(id)}>{label}</button>
        ))}
      </div>
      {(filter.q || narrowed > 0) && (
        <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => { setQ(''); onFilter(NO_FILTER); }}>Clear filters</button>
      )}
    </div>
  );
}

/** `faculty` chooses the routes; `late` shows late work; `onChanged` tells the page around it to count again. */
export function Review({ faculty = false, late = false, onChanged }) {
  const toast = useToast();
  const [view, setView] = useState('waiting');
  const [filter, setFilter] = useState(NO_FILTER);
  const [group, setGroup] = useState('none');
  const [fold, setFold] = useState(undefined); // the open group; null when all are closed
  const [data, setData] = useState(null);
  const [round, setRound] = useState(0);
  const [viewing, setViewing] = useState(null); // the key of the row being looked at
  const [returning, setReturning] = useState(null);
  const [problem, setProblem] = useState(null); // a problem's own panel, for faculty
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ticked, setTicked] = useState(() => new Set()); // late work chosen for a new deadline
  const [extending, setExtending] = useState(null); // the rows being given one
  const base = faculty ? '/coding' : '/practice/team';
  const pictures = `${API}${faculty ? '/coding' : '/practice'}/shots`;

  useEffect(() => {
    // An answer for a list no longer on screen is dropped.
    let current = true;
    const query = new URLSearchParams({ view });
    if (late) query.set('late', '1');
    for (const [key, value] of Object.entries(filter)) if (value) query.set(key, value === true ? '1' : value);
    api(`${base}/review?${query}`)
      .then((next) => current && setData({ ...next, filter }))
      .catch((err) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [base, view, round, late, filter]);

  const again = useCallback(() => {
    setRound((n) => n + 1);
    onChanged?.();
  }, [onChanged]);

  const shown = data?.view === view && data.filter === filter ? data : null;
  const groups = shown ? groupRows(shown.items, group) : null;
  // The order a viewer steps through: group by group when grouped.
  const order = groups ? groups.flatMap((g) => g.rows) : shown?.items ?? [];
  const opened = !groups || fold === null ? null : groups.some((g) => g.key === fold) ? fold : groups[0]?.key;
  const at = viewing ? order.findIndex((row) => keyOf(row) === viewing) : -1;
  const viewRow = at >= 0 ? order[at] : null;
  const neighbour = (i) => (order[i] ? keyOf(order[i]) : null);
  const nextAfter = (row) => {
    const i = order.indexOf(row);
    return neighbour(i + 1) ?? neighbour(i - 1);
  };

  useEffect(() => {
    // The row looked at has gone (decided, or narrowed away).
    if (viewing && shown && !viewRow) setViewing(null);
  }, [viewing, shown, viewRow]);

  const move = (key) => {
    setViewing(key);
    // Keep its group open, so closing the viewer shows where it was.
    const row = order.find((r) => keyOf(r) === key);
    if (row && groups) setFold(groups.find((g) => g.rows.includes(row))?.key);
  };

  const post = (row, ok, reason) => (faculty
    ? api(`/coding/problems/${row.problemId}/solves/${row.userId}`, { method: 'POST', body: { ok, reason, sentAt: row.sentAt } })
    : api('/practice/team/decide', { method: 'POST', body: { ok, reason, sentAt: row.sentAt, problemId: row.problemId, userId: row.userId } }));

  /** Returns an error message, or nothing. `sentAt` stops a decision on pictures since replaced. `then` is the row to look at next. */
  const decide = async (row, ok, reason, then = null) => {
    setError('');
    setBusy(true);
    try {
      await post(row, ok, reason);
      toast(!ok ? 'Sent back' : faculty ? `${late ? 'Approved' : 'Confirmed'}: +${data.xpEach} XP for ${row.name}` : 'Sent to your faculty');
      setViewing(then);
      setReturning(null);
      again();
      setBusy(false);
      return '';
    } catch (err) {
      setBusy(false);
      again();
      return err.message;
    }
  };
  const confirm = async (row, then = null) => {
    const problemText = await decide(row, true, undefined, then);
    if (problemText) {
      setViewing(null);
      setError(problemText);
    }
  };
  /** Confirms (or, for a lead, passes on) a whole group, leaving any with a copied file to be looked at. */
  const confirmAll = async (rows) => {
    const clean = rows.filter((row) => !row.same.length);
    const verb = faculty ? (late ? 'Approve' : 'Confirm') : 'Send to faculty';
    if (!window.confirm(`${verb}: ${plural(clean.length, 'student')}${faculty ? `, +${data.xpEach} XP each` : ''}?`)) return;
    setError('');
    setBusy(true);
    let done = 0;
    let failed = '';
    for (const row of clean) {
      try {
        await post(row, true);
        done += 1;
      } catch (err) {
        failed = err.message;
      }
    }
    setBusy(false);
    toast(`${faculty ? (late ? 'Approved' : 'Confirmed') : 'Sent to your faculty'}: ${plural(done, 'student')}`);
    if (failed) setError(`${clean.length - done} not done: ${failed}`);
    again();
  };
  const undo = async (row) => {
    if (!window.confirm(`Take back the XP from ${row.name} for ${row.title}? It goes back to Waiting.`)) return;
    setError('');
    try {
      await api(`/coding/problems/${row.problemId}/solves/${row.userId}/undo`, { method: 'POST' });
      toast('Taken back. It is waiting again.');
    } catch (err) {
      setError(err.message);
    }
    again();
  };

  // Late work still to be done can be given a later deadline, one card or the ticked ones at once.
  const extendable = late && (view === 'waiting' || view === 'rejected') && shown?.items.length > 0;
  const tickedRows = extendable ? shown.items.filter((row) => ticked.has(keyOf(row))) : [];
  const tick = (row) => setTicked((now) => {
    const next = new Set(now);
    if (!next.delete(keyOf(row))) next.add(keyOf(row));
    return next;
  });
  // Who may decide from this list: faculty any waiting one, a lead those waiting for them.
  // Faculty can also approve late work they sent back earlier.
  const open = view === 'waiting' || (faculty && view === 'leads') || (late && view === 'rejected');
  const bulk = open && view !== 'rejected';
  const decisions = (row, fromViewer = false) => (
    <Decide row={row} xp={data.xpEach} faculty={faculty} late={late} again={view === 'rejected'} busy={busy}
      onConfirm={() => confirm(row, fromViewer ? nextAfter(row) : null)}
      onBack={() => { setViewing(null); setReturning({ row, then: fromViewer ? nextAfter(row) : null }); }} />
  );

  const card = (row) => (
    <li key={keyOf(row)} className="cd-card clay">
      {extendable && (
        <label className="check cd-tick"><input type="checkbox" checked={ticked.has(keyOf(row))} onChange={() => tick(row)} aria-label={`Tick ${row.name} for ${row.title}`} />Tick</label>
      )}
      {row.shots.length > 0 ? (
        <button type="button" className="cd-pic" onClick={() => setViewing(keyOf(row))} aria-label={`Look at ${row.name}’s screenshots for ${row.title}`}>
          <img src={`${pictures}/${row.shots[0]}`} alt="" loading="lazy" />
          {row.shots.length > 1 && <b>1 of {row.shots.length}</b>}
        </button>
      ) : (
        <p className="cd-nopic"><ImageOff aria-hidden="true" />{row.deleted ? 'Screenshots deleted 30 days after the decision' : row.auto ? 'Solved on Codeforces' : 'No screenshot'}</p>
      )}
      <div className="cd-who-sent">
        <strong>{row.name} · {row.regId}</strong>
        <small>{row.title} · {row.written ? 'your faculty’s problem' : row.platform}{row.team ? ` · ${row.team}` : ''}</small>
        {view !== 'confirmed' && view !== 'rejected' && row.sentAt && <small>{row.auto ? 'Solved' : 'Sent'} {when(row.sentAt)}</small>}
        {late && <small>{row.due ? `Deadline was ${shortDay(row.due)}` : 'No deadline now'}</small>}
        {(view === 'confirmed' || view === 'rejected') && (
          <small>
            {view === 'confirmed' ? 'Confirmed' : 'Sent back'}
            {row.decidedBy ? ` by ${row.decidedBy}${row.decidedByLead ? ' (lead)' : ''}` : ''}
            {row.decidedAt ? `, ${when(row.decidedAt)}` : ''}
          </small>
        )}
      </div>
      {row.note && <p className="cd-note">{row.note}</p>}
      {row.checkedBy && view !== 'rejected' && <p className="cd-checked"><Check aria-hidden="true" />Checked by {row.checkedBy} (team lead){row.checkedAt ? `, ${when(row.checkedAt)}` : ''}</p>}
      {view === 'rejected' && row.reason && <p className="cd-note">Reason: {row.reason}</p>}
      {row.proofUrl && <a className="cd-proof" href={row.proofUrl} target="_blank" rel="noopener noreferrer">{row.proofUrl.replace(/^https?:\/\//, '')}</a>}
      {row.same.length > 0 && <div className="tm-flags"><Tag kind="bad" icon={TriangleAlert}>Same file as {row.same.join(', ')}</Tag></div>}
      {open && decisions(row)}
      {extendable && (
        <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => setExtending([row])} aria-label={`Extend the deadline for ${row.name}, ${row.title}`}>
          <CalendarClock aria-hidden="true" />Extend deadline
        </button>
      )}
      {view === 'confirmed' && faculty && (
        <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => undo(row)} aria-label={`Undo ${row.title} for ${row.name}`}><Undo2 aria-hidden="true" />Undo, take back XP</button>
      )}
    </li>
  );

  const groupActions = (g) => {
    const clean = g.rows.filter((row) => !row.same.length).length;
    return (
      <div className="tm-actions">
        {faculty && group === 'problem' && (
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setProblem(g.rows[0].problemId)}>Problem and who has not sent</button>
        )}
        {bulk && clean > 0 && (
          <button type="button" className="btn btn-primary btn-sm clay" disabled={busy} onClick={() => confirmAll(g.rows)}>
            <Check aria-hidden="true" />{faculty ? `${late ? 'Approve' : 'Confirm'} all ${clean}` : `Send all ${clean} to faculty`}
          </button>
        )}
      </div>
    );
  };
  const groupNote = (g) => {
    const flagged = g.rows.filter((row) => row.same.length).length;
    return [plural(g.rows.length, g.word), group === 'problem' && g.rows[0].topic, flagged && `${flagged} with the same file`].filter(Boolean).join(' · ');
  };

  return (
    <>
      <div className="chips-row" role="group" aria-label="Which screenshots">
        {(late ? LATE_VIEWS : faculty ? FACULTY_VIEWS : LEAD_VIEWS).map(([id, label]) => (
          <button key={id} type="button" className="fchip" aria-pressed={view === id} onClick={() => { setError(''); setTicked(new Set()); setView(id); }}>
            {label}{data && <b>{data.counts[id]}</b>}
          </button>
        ))}
      </div>
      <Filters data={data} filter={filter} onFilter={setFilter} group={group} onGroup={(id) => { setGroup(id); setFold(undefined); }} faculty={faculty} />
      <ErrorNote>{error}</ErrorNote>
      {!shown && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {shown && !shown.items.length && <p className="ex-note">{filter === NO_FILTER ? (late ? LATE_EMPTY : EMPTY)[view] : 'Nothing matches these filters.'}</p>}
      {extendable && (
        <div className="tm-box cd-extend">
          <label className="check">
            <input type="checkbox" checked={tickedRows.length === shown.items.length}
              onChange={(e) => setTicked(new Set(e.target.checked ? shown.items.map(keyOf) : []))} />
            Tick all {shown.items.length}
          </label>
          <button type="button" className="btn btn-primary btn-sm clay" disabled={!tickedRows.length} onClick={() => setExtending(tickedRows)}>
            <CalendarClock aria-hidden="true" />Extend deadline for {tickedRows.length} ticked
          </button>
        </div>
      )}
      {shown && shown.items.length > 0 && !groups && <ul className="cd-grid">{shown.items.map(card)}</ul>}
      {groups && (
        <div className="cd-groups">
          {groups.map((g, i) => (
            <TopicFold key={g.key} id={`rv-${i}`} title={g.title} note={groupNote(g)} open={opened === g.key}
              onToggle={() => setFold(opened === g.key ? null : g.key)} actions={groupActions(g)}>
              <ul className="cd-grid">{g.rows.map(card)}</ul>
            </TopicFold>
          ))}
        </div>
      )}
      {shown && shown.counts[view] > shown.items.length && <p className="ex-note">Showing {shown.items.length} of {shown.counts[view]}. Search or filter to find the rest.</p>}
      {viewRow && (
        <Viewer row={viewRow} base={pictures} place={{ at: at + 1, of: order.length, previous: neighbour(at - 1), next: neighbour(at + 1) }}
          onMove={move} onClose={() => setViewing(null)}
          onConfirm={open && !busy ? () => confirm(viewRow, nextAfter(viewRow)) : null}
          onBack={open && !busy && view !== 'rejected' ? () => { setViewing(null); setReturning({ row: viewRow, then: nextAfter(viewRow) }); } : null}>
          {open && decisions(viewRow, true)}
        </Viewer>
      )}
      {extending && (
        <ExtendSheet items={extending} onClose={() => setExtending(null)} onDone={(message) => {
          setExtending(null);
          setTicked(new Set());
          toast(message);
          again();
        }} />
      )}
      {returning && (
        <SendBack row={returning.row} onClose={() => setReturning(null)}
          onSend={(reason) => decide(returning.row, false, reason, returning.then)} />
      )}
      {problem && <ProblemSheet problemId={problem} topics={data?.topics ?? []} onClose={() => setProblem(null)} onChanged={again} />}
    </>
  );
}
