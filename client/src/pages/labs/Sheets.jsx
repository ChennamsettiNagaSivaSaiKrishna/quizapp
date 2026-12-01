// Faculty sheets for a lab: more time, and the report.
import { Download, Hourglass } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural, useToast } from '../../components/ui.jsx';
import { downloadLabReport } from './report.js';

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
        <p className="ex-note">{scope === 'one' ? 'Every problem’s marks, the extra marks and the total.' : 'Each lab’s total and everything added up. Work not marked yet counts 0 until you mark it.'}</p>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="button" className="btn btn-primary clay" onClick={download} disabled={busy || !year || (scope === 'one' && !labId)}><Download aria-hidden="true" />{busy ? 'Preparing…' : 'Download'}</button>
        </SheetActions>
      </div>
    </Sheet>
  );
}
