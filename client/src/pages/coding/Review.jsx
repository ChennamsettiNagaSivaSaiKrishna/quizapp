// The Screenshots tab, for faculty (everyone) and team leads (their own team), and faculty's Late work
// tab. Faculty confirm and give the XP; a lead only looks first at problems a lead assigned. The server
// decides who may do what.
import { CalendarClock, Check, ChevronLeft, ChevronRight, ImageOff, Send, TriangleAlert, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { API, api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, useToast } from '../../components/ui.jsx';
import { when } from '../quizzes/format.js';
import { shortDay, Tag } from '../teams/parts.jsx';
import { ExtendSheet } from './ExtendSheet.jsx';

const FACULTY_VIEWS = [['waiting', 'Waiting for you'], ['leads', 'With team leads'], ['confirmed', 'Confirmed'], ['rejected', 'Sent back']];
const LEAD_VIEWS = [['waiting', 'Waiting for you'], ['faculty', 'With faculty'], ['confirmed', 'Confirmed'], ['rejected', 'Sent back']];
const EMPTY = {
  waiting: 'Nothing to check.', leads: 'Nothing is waiting with a team lead.', faculty: 'Nothing is waiting with your faculty.',
  confirmed: 'Nothing confirmed yet.', rejected: 'Nothing sent back.',
};
const LATE_VIEWS = [['waiting', 'Waiting for you'], ['confirmed', 'Approved'], ['rejected', 'Sent back']];
const LATE_EMPTY = { waiting: 'No late work to approve.', confirmed: 'No late work approved yet.', rejected: 'No late work sent back.' };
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

function Viewer({ row, base, onClose, children }) {
  const [at, setAt] = useState(0);
  const source = `${base}/${row.shots[at]}`;
  return (
    <Sheet title={`${row.name} · ${row.title}`} onClose={onClose} wide>
      <a href={source} target="_blank" rel="noopener noreferrer" aria-label="Open this screenshot at full size">
        <img className="cd-big" src={source} alt={`Screenshot ${at + 1} from ${row.name}`} />
      </a>
      {row.shots.length > 1 && (
        <div className="tm-actions">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setAt(at - 1)} disabled={at === 0}><ChevronLeft aria-hidden="true" />Previous</button>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setAt(at + 1)} disabled={at === row.shots.length - 1}><ChevronRight aria-hidden="true" />Next</button>
        </div>
      )}
      <p className="cd-note">{at + 1} of {row.shots.length}{row.note ? ` · Note: ${row.note}` : ''}</p>
      {children}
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

/** `faculty` chooses the routes; `late` shows late work; `onChanged` tells the page around it to count again. */
export function Review({ faculty = false, late = false, onChanged }) {
  const toast = useToast();
  const [view, setView] = useState('waiting');
  const [data, setData] = useState(null);
  const [round, setRound] = useState(0);
  const [viewing, setViewing] = useState(null);
  const [returning, setReturning] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ticked, setTicked] = useState(() => new Set()); // late work chosen for a new deadline
  const [extending, setExtending] = useState(null); // the rows being given one
  const base = faculty ? '/coding' : '/practice/team';
  const pictures = `${API}${faculty ? '/coding' : '/practice'}/shots`;

  useEffect(() => {
    // An answer for a list no longer on screen is dropped.
    let current = true;
    api(`${base}/review?view=${view}${late ? '&late=1' : ''}`)
      .then((next) => current && setData(next))
      .catch((err) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [base, view, round, late]);

  const again = useCallback(() => {
    setRound((n) => n + 1);
    onChanged?.();
  }, [onChanged]);

  /** Returns an error message, or nothing. `sentAt` stops a decision on pictures since replaced. */
  const decide = async (row, ok, reason) => {
    const body = { ok, reason, sentAt: row.sentAt };
    setError('');
    setBusy(true);
    try {
      if (faculty) await api(`/coding/problems/${row.problemId}/solves/${row.userId}`, { method: 'POST', body });
      else await api('/practice/team/decide', { method: 'POST', body: { ...body, problemId: row.problemId, userId: row.userId } });
      toast(!ok ? 'Sent back' : faculty ? `${late ? 'Approved' : 'Confirmed'}: +${data.xpEach} XP for ${row.name}` : 'Sent to your faculty');
      setViewing(null);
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
  const confirm = async (row) => {
    const problem = await decide(row, true);
    if (problem) {
      setViewing(null);
      setError(problem);
    }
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

  const shown = data?.view === view ? data : null;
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
  const decisions = (row) => (
    <Decide row={row} xp={data.xpEach} faculty={faculty} late={late} again={view === 'rejected'} busy={busy} onConfirm={() => confirm(row)} onBack={() => { setViewing(null); setReturning(row); }} />
  );

  return (
    <>
      <div className="chips-row" role="group" aria-label="Which screenshots">
        {(late ? LATE_VIEWS : faculty ? FACULTY_VIEWS : LEAD_VIEWS).map(([id, label]) => (
          <button key={id} type="button" className="fchip" aria-pressed={view === id} onClick={() => { setError(''); setTicked(new Set()); setView(id); }}>
            {label}{data && <b>{data.counts[id]}</b>}
          </button>
        ))}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {!shown && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {shown && !shown.items.length && <p className="ex-note">{(late ? LATE_EMPTY : EMPTY)[view]}</p>}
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
      {shown && shown.items.length > 0 && (
        <ul className="cd-grid">
          {shown.items.map((row) => (
            <li key={keyOf(row)} className="cd-card clay">
              {extendable && (
                <label className="check cd-tick"><input type="checkbox" checked={ticked.has(keyOf(row))} onChange={() => tick(row)} aria-label={`Tick ${row.name} for ${row.title}`} />Tick</label>
              )}
              {row.shots.length > 0 ? (
                <button type="button" className="cd-pic" onClick={() => setViewing(row)} aria-label={`Look at ${row.name}’s screenshots for ${row.title}`}>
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
          ))}
        </ul>
      )}
      {shown && shown.counts[view] > shown.items.length && <p className="ex-note">Showing {shown.items.length} of {shown.counts[view]}.</p>}
      {viewing && <Viewer row={viewing} base={pictures} onClose={() => setViewing(null)}>{open && decisions(viewing)}</Viewer>}
      {extending && (
        <ExtendSheet items={extending} onClose={() => setExtending(null)} onDone={(message) => {
          setExtending(null);
          setTicked(new Set());
          toast(message);
          again();
        }} />
      )}
      {returning && <SendBack row={returning} onClose={() => setReturning(null)} onSend={(reason) => decide(returning, false, reason)} />}
    </>
  );
}
