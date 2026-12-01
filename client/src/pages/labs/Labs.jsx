// Faculty: every lab, a new one, the report, and the Review tab where marks are given.
import { FileDown, FlaskConical, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { pressMain } from '../../lib/pressMain.js';
import { LabForm } from './LabForm.jsx';
import { span, StateTag, useNow } from './parts.jsx';
import { LabReview } from './Review.jsx';
import { ReportSheet } from './Sheets.jsx';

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

export function Labs() {
  const [labs, setLabs] = useState(null);
  const [params] = useSearchParams();
  // The lab's status table links here with a student to review.
  const [start] = useState(() => (params.get('review') ? { labId: Number(params.get('review')), studentId: Number(params.get('student')) || null } : null));
  const [tab, setTab] = useState(start ? 'review' : 'labs');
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
      {labs?.length > 0 && tab === 'review' && <LabReview labs={labs} start={start} />}
      {adding && <LabForm onClose={() => setAdding(false)} onSaved={(lab) => navigate(`/faculty/labs/${lab.id}`)} />}
      {report && <ReportSheet labs={labs} onClose={() => setReport(false)} />}
    </>
  );
}
