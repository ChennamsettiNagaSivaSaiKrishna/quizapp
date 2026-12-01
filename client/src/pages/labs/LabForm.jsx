// Faculty: a new lab, or changes to one: when, for whom, and its problems.
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';
import { joined, parts } from './parts.jsx';

const EMPTY_PROBLEM = { title: '', description: '', marks: 10 };

function start(lab) {
  if (!lab) {
    const soon = new Date(Math.ceil(Date.now() / 1_800_000) * 1_800_000);
    const { date, time } = parts(soon);
    return { title: '', year: '', sectionIds: [], date, opens: time, closes: parts(new Date(soon.getTime() + 2 * 3_600_000)).time, extraOk: true, problems: [{ ...EMPTY_PROBLEM }] };
  }
  const open = parts(lab.opensAt);
  return {
    title: lab.title, year: String(lab.year), sectionIds: lab.sections.map((s) => s.id), date: open.date, opens: open.time, closes: parts(lab.closesAt).time,
    extraOk: lab.extraOk, problems: lab.problems.map(({ id, title, description, marks }) => ({ id, title, description: description ?? '', marks })),
  };
}

export function LabForm({ lab = null, onClose, onSaved }) {
  const [form, setForm] = useState(() => start(lab));
  const [sections, setSections] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (part) => setForm((now) => ({ ...now, ...part }));
  const setProblem = (i, part) => set({ problems: form.problems.map((p, at) => (at === i ? { ...p, ...part } : p)) });
  const move = (i, by) => {
    const list = [...form.problems];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    set({ problems: list });
  };

  useEffect(() => {
    api('/classes/sections').then((data) => setSections(data.items)).catch(() => {});
  }, []);
  const years = [...new Set(sections.map((s) => s.year))].sort();
  const ofYear = sections.filter((s) => String(s.year) === form.year);
  const total = form.problems.reduce((sum, p) => sum + (Number(p.marks) || 0), 0);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    // A lab that closes before it opens on the same day runs past midnight.
    const opensAt = joined(form.date, form.opens);
    let closesAt = joined(form.date, form.closes);
    if (opensAt && closesAt && new Date(closesAt) <= new Date(opensAt)) closesAt = new Date(new Date(closesAt).getTime() + 86_400_000).toISOString();
    const body = {
      title: form.title, year: form.year, sectionIds: form.sectionIds, opensAt, closesAt, extraOk: form.extraOk,
      problems: form.problems.map((p) => ({ ...p, marks: Number(p.marks) })),
    };
    try {
      onSaved(await api(lab ? `/labs/${lab.id}` : '/labs', { method: lab ? 'PATCH' : 'POST', body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={lab ? 'Change lab' : 'New lab'} onClose={onClose} busy={busy} wide>
      <form className="form" onSubmit={save} noValidate>
        <Field label="Title"><input value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={160} placeholder="Lab 5 · Loops" /></Field>
        <div className="lb-grid">
          <Field label="Date"><input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="Opens"><input type="time" value={form.opens} onChange={(e) => set({ opens: e.target.value })} /></Field>
          <Field label="Closes"><input type="time" value={form.closes} onChange={(e) => set({ closes: e.target.value })} /></Field>
          <Field label="Year">
            <select value={form.year} onChange={(e) => set({ year: e.target.value, sectionIds: [] })}>
              <option value="">Choose</option>
              {(years.length ? years : [1, 2, 3, 4]).map((y) => <option key={y} value={y}>Year {y}</option>)}
            </select>
          </Field>
        </div>
        {ofYear.length > 0 && (
          <div className="chips-row cd-wrap" role="group" aria-label="Sections">
            <span className="cd-label">Sections</span>
            <button type="button" className="fchip" aria-pressed={!form.sectionIds.length} onClick={() => set({ sectionIds: [] })}>All of year {form.year}</button>
            {ofYear.map((s) => (
              <button key={s.id} type="button" className="fchip" aria-pressed={form.sectionIds.includes(s.id)}
                onClick={() => set({ sectionIds: form.sectionIds.includes(s.id) ? form.sectionIds.filter((x) => x !== s.id) : [...form.sectionIds, s.id] })}>{s.name}</button>
            ))}
          </div>
        )}
        <h3 className="lb-h3">Problems · {total} marks</h3>
        <ol className="lb-problems">
          {form.problems.map((p, i) => (
            <li key={p.id ?? `new-${i}`} className="tm-box">
              <div className="lb-problem-head">
                <Field label={`Problem ${i + 1}`}><input value={p.title} onChange={(e) => setProblem(i, { title: e.target.value })} maxLength={160} /></Field>
                <Field label="Marks"><input type="number" inputMode="numeric" min={1} max={100} value={p.marks} onChange={(e) => setProblem(i, { marks: e.target.value })} /></Field>
              </div>
              <label className="field">What to do (optional)
                <textarea className="area neu-in" rows={3} value={p.description} onChange={(e) => setProblem(i, { description: e.target.value })} maxLength={5000} />
              </label>
              <div className="tm-actions">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move problem ${i + 1} up`}><ArrowUp aria-hidden="true" /></button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => move(i, 1)} disabled={i === form.problems.length - 1} aria-label={`Move problem ${i + 1} down`}><ArrowDown aria-hidden="true" /></button>
                <button type="button" className="btn btn-soft btn-sm danger" onClick={() => set({ problems: form.problems.filter((_, at) => at !== i) })} disabled={form.problems.length === 1} aria-label={`Remove problem ${i + 1}`}><Trash2 aria-hidden="true" />Remove</button>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" className="btn btn-soft self-start" onClick={() => set({ problems: [...form.problems, { ...EMPTY_PROBLEM }] })} disabled={form.problems.length >= 30}><Plus aria-hidden="true" />Add a problem</button>
        <label className="check"><input type="checkbox" checked={form.extraOk} onChange={(e) => set({ extraOk: e.target.checked })} />Students may upload extra work</label>
        <p className="ex-note">Uploads are taken only between the opening and closing times. You can give more time while it runs.</p>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Save aria-hidden="true" />{busy ? 'Saving…' : lab ? 'Save changes' : 'Save lab'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
