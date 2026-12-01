// Faculty: one lab while it runs and after: the time, who has sent what, filters, more time and marks.
import { ArrowLeft, FileDown, Hourglass, Pencil, Presentation, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { PageHeader } from '../../components/Page.jsx';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { clock, span, useNow } from './parts.jsx';
import { LabForm } from './LabForm.jsx';
import { ExtendSheet, ReportSheet, StudentReview } from './Sheets.jsx';

const FILTERS = [
  ['all', 'All', () => true],
  ['done', 'Sent all', (s, lab) => s.sent === lab.problems.length],
  ['some', 'Some', (s, lab) => s.sent > 0 && s.sent < lab.problems.length],
  ['none', 'Not started', (s) => s.sent === 0 && s.extras === 0],
  ['check', 'To check', (s) => s.waiting > 0],
];
const MARK = { checked: ['✓', 'c'], sent: ['●', 's'], back: ['↩', 'b'] };

export function LabStatus() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [lab, setLab] = useState(null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [section, setSection] = useState('');
  const [open, setOpen] = useState(null);
  const [sheet, setSheet] = useState('');
  const [error, setError] = useState('');
  const now = useNow();
  const load = useCallback(() => api(`/labs/${id}`).then(setLab).catch((err) => setError(err.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);
  // While it runs, the numbers keep up by themselves.
  useEffect(() => {
    if (lab?.state !== 'open') return undefined;
    const timer = setInterval(() => document.visibilityState === 'visible' && !open && !sheet && load(), 10_000);
    return () => clearInterval(timer);
  }, [lab?.state, load, open, sheet]);

  if (!lab) return <><PageHeader title="Lab" /><ErrorNote>{error}</ErrorNote></>;
  const left = new Date(lab.closesAt).getTime() - now;
  const extended = new Date(lab.lastClose) > new Date(lab.closesAt);
  const sections = [...new Set(lab.students.map((s) => s.section).filter(Boolean))].sort();
  const text = q.trim().toLowerCase();
  const rows = lab.students.filter((s) => FILTERS.find(([key]) => key === filter)[2](s, lab)
    && (!section || s.section === section) && (!text || s.name.toLowerCase().includes(text) || s.regId.toLowerCase().includes(text)));

  const remove = async () => {
    try {
      await api(`/labs/${lab.id}`, { method: 'DELETE' });
      navigate('/faculty/labs');
    } catch (err) {
      setError(err.message);
      setSheet('');
    }
  };

  return (
    <>
      <PageHeader eyebrow={<Link to="/faculty/labs" className="lb-back"><ArrowLeft aria-hidden="true" />Labs</Link>} title={lab.title}
        action={<RowMenu label="More for this lab" items={[
          { text: 'Change lab', icon: Pencil, onSelect: () => setSheet('edit') },
          { text: 'Lab report', icon: FileDown, onSelect: () => setSheet('report') },
          { text: 'Delete lab', icon: Trash2, danger: true, onSelect: () => setSheet('delete') },
        ]} />} />
      <ErrorNote>{error}</ErrorNote>
      <section className={`panel clay lb-timer ${lab.state}`}>
        <div>
          {lab.state === 'open' && left > 0 && <><strong className="lb-big">{clock(left)}</strong><small>left · closes {span(lab).split('to ')[1]}{extended ? ' · some students have more time' : ''}</small></>}
          {lab.state === 'open' && left <= 0 && <><strong>Closed for most</strong><small>Some students still have more time</small></>}
          {lab.state === 'upcoming' && <><strong>Opens {span(lab)}</strong><small>Year {lab.year}{lab.sections.length ? ` · ${lab.sections.map((s) => s.name).join(', ')}` : ''}</small></>}
          {lab.state === 'closed' && <><strong>Closed</strong><small>{span(lab)}</small></>}
        </div>
        <div className="tm-actions">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setSheet('extend')}><Hourglass aria-hidden="true" />{lab.state === 'closed' ? 'Reopen for more time' : 'More time'}</button>
          <Link className="btn btn-primary btn-sm clay" to={`/faculty/labs/${lab.id}/board`}><Presentation aria-hidden="true" />Show live board</Link>
        </div>
      </section>

      <section className="panel clay lb-panel">
        <div className="chips-row cd-wrap" role="group" aria-label="Show">
          {FILTERS.map(([key, label, test]) => <button key={key} type="button" className="fchip" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label} {lab.students.filter((s) => test(s, lab)).length}</button>)}
        </div>
        <div className="lb-grid">
          <Field label="Search"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or roll no." /></Field>
          {sections.length > 1 && <Field label="Section"><select value={section} onChange={(e) => setSection(e.target.value)}><option value="">All sections</option>{sections.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>}
        </div>
        <div className="lb-scroll">
          <table className="lb-table">
            <thead><tr><th scope="col">Student</th>{lab.problems.map((p, i) => <th key={p.id} scope="col" title={p.title}>P{i + 1}</th>)}<th scope="col">Extra</th><th scope="col">Marks</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} onClick={() => setOpen(s.id)} data-tap>
                  <th scope="row"><button type="button" className="tm-link" onClick={() => setOpen(s.id)}>{s.name}</button><small>{s.regId}{s.section ? ` · ${s.section}` : ''}</small></th>
                  {lab.problems.map((p) => {
                    const w = s.works[p.id];
                    const [mark, kind] = w ? MARK[w.status] : ['○', 'n'];
                    return <td key={p.id} className={`lb-d ${kind}`} aria-label={w ? `${p.title}: ${w.status}` : `${p.title}: nothing yet`}>{w?.status === 'checked' ? w.marks : mark}</td>;
                  })}
                  <td>{s.extras || ''}</td>
                  <td>{s.total} / {lab.max}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="ex-note">No one matches.</p>}
        <p className="ex-note"><span className="lb-d c">7</span> marks given · <span className="lb-d s">●</span> sent, to check · <span className="lb-d b">↩</span> sent back · <span className="lb-d n">○</span> nothing yet. Tap a student to give marks.</p>
      </section>

      {open && <StudentReview lab={lab} studentId={open} order={rows.map((s) => s.id)} onMove={setOpen} onClose={() => setOpen(null)} onChanged={load} />}
      {sheet === 'extend' && <ExtendSheet lab={lab} onClose={() => setSheet('')} onDone={() => { setSheet(''); load(); }} />}
      {sheet === 'edit' && <LabForm lab={lab} onClose={() => setSheet('')} onSaved={(data) => { setLab(data); setSheet(''); }} />}
      {sheet === 'report' && <ReportSheet labs={[{ ...lab, state: lab.state }]} start={lab} onClose={() => setSheet('')} />}
      {sheet === 'delete' && (
        <Sheet title="Delete this lab?" onClose={() => setSheet('')}>
          <p className="ex-note">{lab.title}, its problems, all {plural(lab.students.reduce((n, s) => n + s.sent + s.extras, 0), 'upload')} and their marks are removed. A backup you downloaded earlier still has them.</p>
          <SheetActions onCancel={() => setSheet('')}><button type="button" className="btn btn-danger clay" onClick={remove}><Trash2 aria-hidden="true" />Delete lab</button></SheetActions>
        </Sheet>
      )}
    </>
  );
}
