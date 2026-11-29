// Proctoring review: pick a quiz, see its attempts worst first, open one, export, and look after the photos.
import { ChevronDown, Download, FileSpreadsheet, FileText, ListChecks, ShieldCheck, Trash2, VideoOff } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, Field, plural, useToast } from '../../components/ui.jsx';
import { duration } from '../student/format.js';
import { AttemptPanel, Level } from './AttemptPanel.jsx';
import { ClearPhotos } from './ClearPhotos.jsx';
import { backupUrl, LEVELS, size } from './format.js';
import { downloadIntegrity } from './integrityFile.js';

function Export({ report, onError }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const download = async (format) => {
    setBusy(true);
    onError('');
    try {
      await downloadIntegrity(report, format);
      toast('Report downloaded');
    } catch {
      onError('The file could not be made. Try the other format.');
    }
    setBusy(false);
  };
  return (
    <span className="split">
      <button type="button" className="btn btn-soft btn-sm" onClick={() => download('xlsx')} disabled={busy} aria-label="Export the integrity report to Excel">
        <Download aria-hidden="true" />{busy ? 'Preparing…' : 'Export'}
      </button>
      <RowMenu label="Choose an export format" className="btn btn-soft btn-sm" disabled={busy}
        items={[
          { text: 'Excel (.xlsx)', icon: FileSpreadsheet, onSelect: () => download('xlsx') },
          { text: 'PDF', icon: FileText, onSelect: () => download('pdf') },
        ]}>
        <ChevronDown aria-hidden="true" />
      </RowMenu>
    </span>
  );
}

function Row({ row, onOpen }) {
  return (
    <li>
      <button type="button" className="pr-row" onClick={onOpen}>
        <Level level={row.level} />
        <span>
          <strong>{row.name}</strong>
          <small>{row.regId}{row.attemptNo > 1 ? ` · attempt ${row.attemptNo}` : ''}</small>
        </span>
        <span className="why">{row.reasons.join(' · ') || 'Nothing noticed'}</span>
        <span className="end">
          {row.submittedAt ? `${row.score} / ${row.total}` : 'In progress'}
          <small>{row.timeSec === null ? '' : duration(row.timeSec)}{row.photos ? ` · ${plural(row.photos, 'photo')}` : ''}</small>
        </span>
      </button>
    </li>
  );
}

function Storage({ storage, quizId, onClear }) {
  const used = Math.min(100, (storage.bytes / storage.ceilingBytes) * 100);
  return (
    <section className="pr-store clay" aria-label="Photo storage">
      <div>
        <strong>Photos: {size(storage.bytes)} of {size(storage.ceilingBytes)}</strong>
        <div className="pr-track" aria-hidden="true"><i style={{ width: `${used}%` }} /></div>
        <small>{plural(storage.count, 'photo')}. Each is deleted {plural(storage.days, 'day')} after it was taken.</small>
      </div>
      {storage.count > 0 && (
        <>
          <a className="btn btn-soft btn-sm" href={backupUrl()} download><Download aria-hidden="true" />Backup all (.zip)</a>
          {quizId && <a className="btn btn-soft btn-sm" href={backupUrl(quizId)} download><Download aria-hidden="true" />This quiz (.zip)</a>}
          <button type="button" className="btn btn-soft btn-sm danger" onClick={onClear}><Trash2 aria-hidden="true" />Clear photos</button>
        </>
      )}
    </section>
  );
}

export function ReviewPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [overview, setOverview] = useState(null);
  const [report, setReport] = useState(null);
  const [level, setLevel] = useState('all');
  const [open, setOpen] = useState(null);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');

  const quizzes = overview?.quizzes ?? [];
  const wanted = Number(params.get('quiz'));
  const quiz = quizzes.find((item) => item.id === wanted) ?? quizzes[0] ?? null;
  const quizId = quiz?.id ?? null;
  // A quiz with a backup link only when it has photos to put in it.
  const photoQuizId = quiz?.photos ? quiz.id : null;

  const loadOverview = useCallback(() => api('/proctoring').then(setOverview).catch((err) => setError(err.message)), []);
  const loadReport = useCallback((id) => api(`/quizzes/${id}/integrity`).then(setReport).catch((err) => setError(err.message)), []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setReport(null);
    setLevel('all');
    if (quizId) loadReport(quizId);
  }, [quizId, loadReport]);

  const cleared = (message) => {
    setClearing(false);
    toast(message);
    loadOverview();
    if (quizId) loadReport(quizId);
  };

  const shown = report?.rows.filter((row) => level === 'all' || row.level === level) ?? [];
  const mode = quiz?.proctored === 'full' ? 'Full proctoring' : 'Warnings only';

  return (
    <>
      <PageHeader
        eyebrow={quiz ? `${plural(quiz.attempts, 'attempt')} · ${mode}` : 'Faculty'}
        title="Proctoring review"
        action={report?.rows.length ? <Export report={report} onError={setError} /> : null}
      />
      <ErrorNote>{error}</ErrorNote>
      {overview?.camera === false && (
        <p className="rw-note"><VideoOff aria-hidden="true" /><span>Camera proctoring is switched off. New attempts record warnings and screen rules only.</span></p>
      )}
      {!overview && !error &&<div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {overview && !quiz && (
        <EmptyState icon={ShieldCheck} title="Nothing to review">Quizzes with proctoring appear here once a student has started one.</EmptyState>
      )}
      {quiz && (
        <>
          <div className="pr-pick">
            <Field label="Quiz" icon={ListChecks}>
              <select value={quiz.id} onChange={(e) => setParams({ quiz: e.target.value }, { replace: true })}>
                {quizzes.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </Field>
          </div>
          {report && (
            <>
              <div className="chips-row" role="group" aria-label="Show level">
                <button type="button" className="fchip" aria-pressed={level === 'all'} onClick={() => setLevel('all')}>All<b>{report.rows.length}</b></button>
                {LEVELS.map(([id, label]) => (
                  <button key={id} type="button" className="fchip" aria-pressed={level === id} onClick={() => setLevel(id)}>{label}<b>{report.levels[id]}</b></button>
                ))}
              </div>
              <p className="ex-note">Levels only suggest which attempts to look at. You decide what happened.</p>
              {shown.length
                ? <ul className="pr-list">{shown.map((row) => <Row key={row.attemptId} row={row} onOpen={() => setOpen(row)} />)}</ul>
                : <p className="ex-note">No attempts at this level.</p>}
            </>
          )}
        </>
      )}
      {overview && (quiz || overview.storage.count > 0) && <Storage storage={overview.storage} quizId={photoQuizId} onClear={() => setClearing(true)} />}
      {open && <AttemptPanel attemptId={open.attemptId} name={open.name} onClose={() => setOpen(null)} />}
      {clearing && <ClearPhotos quiz={quiz} onClose={() => setClearing(false)} onDone={cleared} />}
    </>
  );
}
