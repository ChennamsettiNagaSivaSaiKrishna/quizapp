// Faculty: the problem list, who has each problem, and the screenshots students send.
import { Code, Plus, Upload, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useToast } from '../../components/ui.jsx';
import { Bar } from '../teams/parts.jsx';
import { siteLine } from './parts.jsx';
import { AddProblem, AssignProblem, ProblemSheet } from './ProblemSheets.jsx';
import { ProblemUpload } from './ProblemUpload.jsx';
import { Review } from './Review.jsx';

export function CodingPage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('problems');
  const [adding, setAdding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [assigning, setAssigning] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/coding').then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        eyebrow={data ? `${plural(data.problems.length, 'problem')} · ${plural(data.toCheck, 'screenshot')} waiting` : 'Faculty'}
        title="Coding"
        action={(
          <div className="tm-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setUploading(true)}><Upload aria-hidden="true" />Upload problems</button>
            <button type="button" className="btn btn-primary btn-sm clay" onClick={() => setAdding(true)}><Plus aria-hidden="true" />Add problem</button>
          </div>
        )}
      />
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && (
        <div className="tabs neu-in cd-tabs" role="tablist" aria-label="Coding">
          <button type="button" role="tab" aria-selected={tab === 'problems'} onClick={() => setTab('problems')}>Problems</button>
          <button type="button" role="tab" aria-selected={tab === 'shots'} onClick={() => setTab('shots')}>Screenshots{data.toCheck > 0 ? ` · ${data.toCheck}` : ''}</button>
        </div>
      )}
      {tab === 'shots' && <Review faculty onChanged={load} />}
      {tab === 'problems' && data && !data.problems.length && (
        <EmptyState icon={Code} title="No problems yet">Add a link from Codeforces, LeetCode or another site, or write your own problem, then assign it.</EmptyState>
      )}
      {tab === 'problems' && data && data.problems.length > 0 && (
        <section className="panel clay tm-panel" aria-labelledby="problems-heading">
          <h2 id="problems-heading">Your problems</h2>
          {data.problems.map((problem) => (
            <div key={problem.id} className="tm-line cd-problem">
              <Code aria-hidden="true" />
              <div>
                <button type="button" className="tm-link" onClick={() => setOpen(problem.id)}>{problem.title}</button>
                <small>{siteLine(problem)}{problem.assignedTo ? ` · ${problem.assignedTo}` : ''}</small>
              </div>
              <div className="tm-person">
                <Bar done={problem.solved} total={problem.assigned} label={`${problem.title}: solved`} />
                <small>{problem.assigned ? `${problem.solved} of ${problem.assigned} solved` : 'Not assigned'}</small>
              </div>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setAssigning(problem)} aria-label={`Assign ${problem.title}`}><UserPlus aria-hidden="true" />Assign</button>
            </div>
          ))}
        </section>
      )}
      {adding && <AddProblem onClose={() => setAdding(false)} onAdded={(problem) => { setAdding(false); toast(`Added ${problem.title}`); load(); }} />}
      {uploading && <ProblemUpload onClose={() => setUploading(false)} onAdded={load} />}
      {assigning && <AssignProblem problem={assigning} onClose={() => setAssigning(null)} onDone={(message) => { setAssigning(null); toast(message); load(); }} />}
      {open && <ProblemSheet problemId={open} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
