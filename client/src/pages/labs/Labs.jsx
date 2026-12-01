// Faculty: every lab, a new one, the report, and the Review tab where marks are given.
import { FileDown, FlaskConical, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { pressMain } from '../../lib/pressMain.js';
import { Tag } from '../teams/parts.jsx';
import { LabForm } from './LabForm.jsx';
import { span, StateTag, useNow } from './parts.jsx';
import { ReportSheet, StudentReview } from './Sheets.jsx';

function LabLine({ lab, now, onOpen }) {
  return (
    <div className="tm-line lb-line" data-tap onClick={pressMain}>
      <FlaskConical aria-hidden="true" />
      <div>
        <button type="button" className="tm-link" data-main onClick={() => onOpen(lab.id)}>{lab.title}</button>
        <small>{span(lab)} · Year {lab.year}{lab.sections.length ? ` · ${lab.sections.map((s) => s.name).join(', ')}` : ''} · {plural(lab.problems, 'problem')}</small>
      </div>
      <div className="lb-line-end">
        <StateTag lab={lab} now={now} />
        <small>{lab.sentBy} of {lab.students} sent{lab.toCheck ? ` · ${lab.toCheck} to check` : ''}</small>
      </div>
    </div>
  );
}

const SHOW = [['check', 'To check'], ['checked', 'Marked'], ['all', 'Everyone']];
/** Pick a lab, then students with work to mark. */
function ReviewTab({ labs }) {
  const first = labs.find((l) => l.toCheck) ?? labs.find((l) => l.state !== 'upcoming');
  const [labId, setLabId] = useState(first ? String(first.id) : '');
  const [lab, setLab] = useState(null);
  const [show, setShow] = useState('check');
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (labId) api(`/labs/${labId}`).then(setLab).catch((err) => setError(err.message));
  }, [labId]);
  useEffect(() => {
    setLab(null);
    load();
  }, [load]);

  const rows = (lab?.students ?? []).filter((s) => (show === 'check' ? s.waiting > 0 : show === 'checked' ? s.checked > 0 : true));
  return (
    <section className="panel clay lb-panel">
      <div className="lb-grid">
        <Field label="Lab"><select value={labId} onChange={(e) => setLabId(e.target.value)}><option value="">Choose</option>{labs.filter((l) => l.state !== 'upcoming').map((l) => <option key={l.id} value={l.id}>{l.title}{l.toCheck ? ` · ${l.toCheck} to check` : ''}</option>)}</select></Field>
      </div>
      <div className="chips-row cd-wrap" role="group" aria-label="Show">
        {SHOW.map(([id, label]) => <button key={id} type="button" className="fchip" aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>)}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {lab && !rows.length && <p className="ex-note">{show === 'check' ? 'Nothing waiting for marks in this lab.' : 'No one here yet.'}</p>}
      {lab && rows.map((s) => (
        <div key={s.id} className="tm-line" data-tap onClick={pressMain}>
          <div>
            <button type="button" className="tm-link" data-main onClick={() => setOpen(s.id)}>{s.name}</button>
            <small>{s.regId}{s.section ? ` · ${s.section}` : ''} · {s.sent} of {lab.problems.length} sent{s.extras ? ` · ${plural(s.extras, 'extra')}` : ''}</small>
          </div>
          <div className="lb-line-end">
            {s.waiting > 0 && <Tag kind="warn">{s.waiting} to check</Tag>}
            <small>{s.total} / {lab.max}</small>
          </div>
        </div>
      ))}
      {open && lab && <StudentReview lab={lab} studentId={open} order={rows.map((s) => s.id)} onMove={setOpen} onClose={() => setOpen(null)} onChanged={load} />}
    </section>
  );
}

export function Labs() {
  const [labs, setLabs] = useState(null);
  const [tab, setTab] = useState('labs');
  const [adding, setAdding] = useState(false);
  const [report, setReport] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const now = useNow();
  const load = useCallback(() => api('/labs').then((data) => setLabs(data.items)).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <>
      <PageHeader title="Labs" action={<button type="button" className="btn btn-primary clay" onClick={() => setAdding(true)}><Plus aria-hidden="true" />New lab</button>} />
      <div className="tabs neu-in" role="tablist" aria-label="Labs">
        <button type="button" role="tab" aria-selected={tab === 'labs'} onClick={() => setTab('labs')}>Labs</button>
        <button type="button" role="tab" aria-selected={tab === 'review'} onClick={() => setTab('review')}>Review{labs?.some((l) => l.toCheck) ? ` · ${labs.reduce((n, l) => n + l.toCheck, 0)}` : ''}</button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {!labs && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {labs && !labs.length && <EmptyState icon={FlaskConical} title="No labs yet">Make a lab with its date, time and problems. Students send screenshots while it is open.</EmptyState>}
      {labs?.length > 0 && tab === 'labs' && (
        <section className="panel clay lb-panel">
          {labs.map((lab) => <LabLine key={lab.id} lab={lab} now={now} onOpen={(id) => navigate(`/faculty/labs/${id}`)} />)}
          <button type="button" className="btn btn-soft self-start" onClick={() => setReport(true)}><FileDown aria-hidden="true" />Lab report</button>
        </section>
      )}
      {labs?.length > 0 && tab === 'review' && <ReviewTab labs={labs} />}
      {adding && <LabForm onClose={() => setAdding(false)} onSaved={(lab) => navigate(`/faculty/labs/${lab.id}`)} />}
      {report && <ReportSheet labs={labs} onClose={() => setReport(false)} />}
    </>
  );
}
