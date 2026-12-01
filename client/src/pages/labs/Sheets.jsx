// Faculty sheets for a lab: checking one student's work, more time, and the report.
import { Check, ChevronLeft, ChevronRight, Download, Hourglass, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural, useToast } from '../../components/ui.jsx';
import { when } from '../quizzes/format.js';
import { Tag } from '../teams/parts.jsx';
import { downloadLabReport } from './report.js';
import { at, SHOTS, WORK_TEXT } from './parts.jsx';

function Pictures({ ids, label }) {
  if (!ids.length) return null;
  return (
    <div className="lb-pics">
      {ids.map((id, i) => <a key={id} href={`${SHOTS.faculty}/${id}`} target="_blank" rel="noopener noreferrer"><img src={`${SHOTS.faculty}/${id}`} alt={`${label}, screenshot ${i + 1}`} loading="lazy" /></a>)}
    </div>
  );
}

function ProblemWork({ problem, work, onDone }) {
  const [marks, setMarks] = useState(String(work?.marks ?? problem.marks));
  const [reason, setReason] = useState('');
  const [back, setBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const given = Number(marks);
  const fine = Number.isInteger(given) && given >= 0 && given <= problem.marks;

  const act = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      await api(`/labs/works/${work.id}/${path}`, { method: 'POST', body });
      setBack(false);
      onDone();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <section className="tm-box lb-work">
      <div className="lb-row">
        <strong>{problem.position + 1}. {problem.title}</strong>
        {work ? <Tag kind={work.status === 'checked' ? 'good' : work.status === 'back' ? 'bad' : 'warn'}>{work.status === 'checked' ? `${work.marks} / ${problem.marks}` : WORK_TEXT[work.status]}</Tag> : <Tag>Not sent</Tag>}
      </div>
      {work && (
        <>
          <small className="ex-note">Sent {when(work.sentAt)}{work.note ? ` · “${work.note}”` : ''}{work.reason ? ` · Sent back: ${work.reason}` : ''}</small>
          <Pictures ids={work.shots} label={problem.title} />
          {work.status !== 'back' && (
            <div className="lb-mark">
              <Field label={`Marks out of ${problem.marks}`} invalid={!fine}>
                <input type="number" inputMode="numeric" min={0} max={problem.marks} value={marks} onChange={(e) => setMarks(e.target.value)} aria-label={`Marks for ${problem.title}`} />
              </Field>
              <button type="button" className="btn btn-primary btn-sm clay" disabled={busy || !fine} onClick={() => act('marks', { marks: given })}><Check aria-hidden="true" />{work.status === 'checked' ? 'Change marks' : 'Give marks'}</button>
              <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => setBack(!back)} aria-expanded={back}><Undo2 aria-hidden="true" />Send back</button>
            </div>
          )}
          {back && (
            <div className="lb-mark">
              <Field label="What is wrong"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus /></Field>
              <button type="button" className="btn btn-danger btn-sm clay" disabled={busy || !reason.trim()} onClick={() => act('back', { reason })}>Send back</button>
            </div>
          )}
          <ErrorNote>{error}</ErrorNote>
        </>
      )}
    </section>
  );
}

/** One student's work in a lab, with marks. ← → move between `order` (student ids). */
export function StudentReview({ lab, studentId, order: given, onMove, onClose, onChanged }) {
  // The list as it was when opened: marking someone can drop them from a filter, but not from here.
  const [order] = useState(given);
  const [works, setWorks] = useState(null);
  const [error, setError] = useState('');
  const student = lab.students.find((s) => s.id === studentId);
  const place = order.indexOf(studentId);

  useEffect(() => {
    setWorks(null);
    api(`/labs/${lab.id}/students/${studentId}`).then((data) => setWorks(data.items)).catch((err) => setError(err.message));
  }, [lab.id, studentId]);
  useEffect(() => {
    const press = (event) => {
      if (event.target.closest?.('input, textarea, select')) return;
      if (event.key === 'ArrowLeft' && place > 0) onMove(order[place - 1]);
      if (event.key === 'ArrowRight' && place < order.length - 1) onMove(order[place + 1]);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [order, place, onMove]);

  const reload = () => {
    api(`/labs/${lab.id}/students/${studentId}`).then((data) => setWorks(data.items)).catch((err) => setError(err.message));
    onChanged();
  };
  const extras = works?.filter((w) => w.problemId === null) ?? [];

  return (
    <Sheet title={`${student?.name ?? ''} · ${student?.regId ?? ''}`} onClose={onClose} wide>
      <ErrorNote>{error}</ErrorNote>
      {!works && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {works && (
        <div className="lb-review">
          {lab.problems.map((p) => <ProblemWork key={`${p.id}-${works.find((w) => w.problemId === p.id)?.sentAt ?? ''}`} problem={p} work={works.find((w) => w.problemId === p.id)} onDone={reload} />)}
          <section className="tm-box lb-work">
            <div className="lb-row"><strong>Extra work</strong><Tag>{plural(extras.length, 'piece')}</Tag></div>
            {extras.map((w) => (
              <div key={w.id}>
                <small className="ex-note">{at(w.sentAt)}{w.note ? ` · “${w.note}”` : ''}</small>
                <Pictures ids={w.shots} label="Extra work" />
              </div>
            ))}
          </section>
        </div>
      )}
      <div className="cd-steps">
        <button type="button" className="btn btn-soft btn-sm" onClick={() => onMove(order[place - 1])} disabled={place <= 0}><ChevronLeft aria-hidden="true" />Previous student</button>
        <span className="cd-note">{place + 1} of {order.length}</span>
        <button type="button" className="btn btn-soft btn-sm" onClick={() => onMove(order[place + 1])} disabled={place >= order.length - 1}>Next student<ChevronRight aria-hidden="true" /></button>
      </div>
    </Sheet>
  );
}

const MINUTES = [10, 15, 30];
export function ExtendSheet({ lab, onClose, onDone }) {
  const [minutes, setMinutes] = useState(15);
  const [time, setTime] = useState('');
  const [who, setWho] = useState('all');
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  const save = async () => {
    setBusy(true);
    setError('');
    let closesAt;
    if (time) {
      const d = new Date(lab.closesAt);
      const [h, m] = time.split(':').map(Number);
      d.setHours(h, m, 0, 0);
      if (d <= new Date()) d.setDate(d.getDate() + 1);
      closesAt = d.toISOString();
    }
    try {
      await api(`/labs/${lab.id}/extend`, { method: 'POST', body: { ...(time ? { closesAt } : { minutes }), ...(who === 'some' ? { userIds: chosen } : {}) } });
      toast(who === 'some' ? `More time for ${plural(chosen.length, 'student')}` : 'The lab has more time');
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={`More time · ${lab.title}`} onClose={onClose} busy={busy}>
      <div className="form">
        <div className="chips-row cd-wrap" role="group" aria-label="How much more">
          {MINUTES.map((m) => <button key={m} type="button" className="fchip" aria-pressed={!time && minutes === m} onClick={() => { setMinutes(m); setTime(''); }}>+{m} min</button>)}
        </div>
        <Field label="Or close at"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        <fieldset className="bk-modes">
          <legend className="sr-only">For whom</legend>
          <label className={who === 'all' ? 'on' : ''}><input type="radio" checked={who === 'all'} onChange={() => setWho('all')} /><span><strong>The whole lab</strong></span></label>
          <label className={who === 'some' ? 'on' : ''}><input type="radio" checked={who === 'some'} onChange={() => setWho('some')} /><span><strong>Only chosen students</strong></span></label>
        </fieldset>
        {who === 'some' && (
          <ul className="lb-pick">
            {lab.students.map((s) => (
              <li key={s.id}><label className="check"><input type="checkbox" checked={chosen.includes(s.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, s.id] : chosen.filter((x) => x !== s.id))} />{s.name} · {s.regId}</label></li>
            ))}
          </ul>
        )}
        <p className="ex-note">After the time is up the server refuses every upload, even from a page left open.</p>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="button" className="btn btn-primary clay" onClick={save} disabled={busy || (who === 'some' && !chosen.length)}><Hourglass aria-hidden="true" />Give more time</button>
        </SheetActions>
      </div>
    </Sheet>
  );
}

const FORMATS = [['xlsx', 'Excel'], ['pdf', 'PDF'], ['docx', 'Word']];
/** One lab, chosen labs, or every lab so far, added up. */
export function ReportSheet({ labs, start = null, onClose }) {
  const years = [...new Set(labs.map((l) => l.year))].sort();
  const [year, setYear] = useState(String(start?.year ?? years[0] ?? ''));
  const [scope, setScope] = useState(start ? 'one' : 'all');
  const [labId, setLabId] = useState(String(start?.id ?? ''));
  const [section, setSection] = useState('');
  const [format, setFormat] = useState('xlsx');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const past = labs.filter((l) => String(l.year) === year && l.state !== 'upcoming');
  const sections = [...new Map(past.flatMap((l) => l.sections).map((s) => [s.id, s])).values()];

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const query = new URLSearchParams({ year, labs: scope === 'one' ? labId : 'all', ...(section ? { section } : {}) });
      const data = await api(`/labs/report?${query}`);
      if (!data.labs.length) throw new Error('No lab has opened yet for this choice');
      await downloadLabReport(data, { year, section: sections.find((s) => String(s.id) === section)?.name, tillNow: scope === 'all' }, format);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title="Lab report" onClose={onClose} busy={busy}>
      <div className="form">
        <div className="chips-row cd-wrap" role="group" aria-label="Which labs">
          <button type="button" className="fchip" aria-pressed={scope === 'one'} onClick={() => setScope('one')}>One lab</button>
          <button type="button" className="fchip" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>Till now (added up)</button>
        </div>
        <div className="lb-grid">
          <Field label="Year"><select value={year} onChange={(e) => { setYear(e.target.value); setLabId(''); setSection(''); }}>{years.map((y) => <option key={y} value={y}>Year {y}</option>)}</select></Field>
          {scope === 'one' && (
            <Field label="Lab"><select value={labId} onChange={(e) => setLabId(e.target.value)}><option value="">Choose</option>{past.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select></Field>
          )}
          <Field label="Section"><select value={section} onChange={(e) => setSection(e.target.value)}><option value="">All sections</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="File"><select value={format} onChange={(e) => setFormat(e.target.value)}>{FORMATS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></Field>
        </div>
        <p className="ex-note">{scope === 'one' ? 'Every problem’s marks, extra work and the total.' : 'Each lab’s total and everything added up. Work not marked yet counts 0 until you mark it.'}</p>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="button" className="btn btn-primary clay" onClick={download} disabled={busy || !year || (scope === 'one' && !labId)}><Download aria-hidden="true" />{busy ? 'Preparing…' : 'Download'}</button>
        </SheetActions>
      </div>
    </Sheet>
  );
}
