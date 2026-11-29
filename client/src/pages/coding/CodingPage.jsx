// Faculty: the problem list by topic, who has each problem, and the screenshots students send.
import { Code, FolderPlus, Pencil, Plus, Trash2, Upload, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useToast } from '../../components/ui.jsx';
import { pressMain } from '../../lib/pressMain.js';
import { Bar } from '../teams/parts.jsx';
import { siteLine } from './parts.jsx';
import { AddProblem, AssignProblem, ProblemSheet, TopicName } from './ProblemSheets.jsx';
import { ProblemUpload } from './ProblemUpload.jsx';
import { Review } from './Review.jsx';

function ProblemRow({ problem, onOpen, onAssign }) {
  return (
    <div className="tm-line cd-problem" data-tap onClick={pressMain}>
      <Code aria-hidden="true" />
      <div>
        <button type="button" className="tm-link" data-main onClick={() => onOpen(problem.id)}>{problem.title}</button>
        <small>{siteLine(problem)}{problem.assignedTo ? ` · ${problem.assignedTo}` : ''}</small>
      </div>
      <div className="tm-person">
        <Bar done={problem.solved} total={problem.assigned} label={`${problem.title}: solved`} />
        <small>{problem.assigned ? `${problem.solved} of ${problem.assigned} solved` : 'Not assigned'}</small>
      </div>
      <button type="button" className="btn btn-soft btn-sm" onClick={() => onAssign(problem)} aria-label={`Assign ${problem.title}`}><UserPlus aria-hidden="true" />Assign</button>
    </div>
  );
}

function summary(problems) {
  if (!problems.length) return 'No problems yet';
  const assigned = problems.reduce((sum, p) => sum + p.assigned, 0);
  const solved = problems.reduce((sum, p) => sum + p.solved, 0);
  return `${plural(problems.length, 'problem')} · ${assigned ? `${solved} of ${assigned} solved` : 'not assigned yet'}`;
}

export function CodingPage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('problems');
  const [adding, setAdding] = useState(null); // { topic } while the form is open
  const [uploading, setUploading] = useState(null); // { topic }
  const [naming, setNaming] = useState(null); // { topic: null for a new one }
  const [assigning, setAssigning] = useState(null); // { problem } or { topic }
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/coding').then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const removeTopic = async (topic, count) => {
    if (!window.confirm(`Delete the topic ${topic.name}? ${count ? `Its ${plural(count, 'problem')} stay, with no topic.` : 'It has no problems.'}`)) return;
    setError('');
    try {
      await api(`/coding/topics/${topic.id}`, { method: 'DELETE' });
      toast(`Deleted the topic ${topic.name}`);
    } catch (err) {
      setError(err.message);
    }
    load();
  };

  const topics = data?.topics ?? [];
  const rows = (problems) => problems.map((problem) => <ProblemRow key={problem.id} problem={problem} onOpen={setOpen} onAssign={(p) => setAssigning({ problem: p })} />);
  const loose = data?.problems.filter((p) => !p.topicId) ?? [];

  return (
    <>
      <PageHeader
        eyebrow={data ? `${plural(data.problems.length, 'problem')} · ${plural(data.toCheck, 'screenshot')} waiting` : 'Faculty'}
        title="Coding"
        action={(
          <div className="tm-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setUploading({ topic: '' })} disabled={!data}><Upload aria-hidden="true" />Upload problems</button>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setNaming({ topic: null })}><FolderPlus aria-hidden="true" />New topic</button>
            <button type="button" className="btn btn-primary btn-sm clay" onClick={() => setAdding({ topic: '' })} disabled={!data}><Plus aria-hidden="true" />Add problem</button>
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
      {tab === 'problems' && data && !data.problems.length && !topics.length && (
        <EmptyState icon={Code} title="No problems yet">Add a link from Codeforces, LeetCode or another site, or write your own problem, then assign it.</EmptyState>
      )}
      {tab === 'problems' && data && topics.map((topic) => {
        const own = data.problems.filter((p) => p.topicId === topic.id);
        return (
          <section key={topic.id} className="panel clay tm-panel cd-topic" aria-labelledby={`topic-${topic.id}`}>
            <div className="cd-topic-head">
              <div>
                <h2 id={`topic-${topic.id}`}>{topic.name}</h2>
                <small>{summary(own)}</small>
              </div>
              <div className="tm-actions">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setUploading({ topic: String(topic.id) })} aria-label={`Upload problems to ${topic.name}`}><Upload aria-hidden="true" />Upload</button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setAdding({ topic: String(topic.id) })} aria-label={`Add a problem to ${topic.name}`}><Plus aria-hidden="true" />Add</button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setAssigning({ topic })} disabled={!own.length} aria-label={`Assign all of ${topic.name}`}><UserPlus aria-hidden="true" />Assign all</button>
                <RowMenu label={`More for the topic ${topic.name}`} items={[
                  { text: 'Rename', icon: Pencil, onSelect: () => setNaming({ topic }) },
                  { text: 'Delete topic', icon: Trash2, danger: true, onSelect: () => removeTopic(topic, own.length) },
                ]} />
              </div>
            </div>
            {rows(own)}
          </section>
        );
      })}
      {tab === 'problems' && data && loose.length > 0 && (
        <section className="panel clay tm-panel" aria-labelledby="problems-heading">
          <h2 id="problems-heading">{topics.length ? 'No topic' : 'Your problems'}</h2>
          {rows(loose)}
        </section>
      )}
      {adding && (
        <AddProblem topics={topics} topic={adding.topic} onClose={() => setAdding(null)} onAdded={(problem) => {
          setAdding(null);
          toast(`Added ${problem.title}${problem.given ? ` and gave it to ${plural(problem.given, 'student')}` : ''}`);
          load();
        }} />
      )}
      {uploading && <ProblemUpload topics={topics} topic={uploading.topic} onClose={() => setUploading(null)} onAdded={load} />}
      {naming && <TopicName topic={naming.topic} onClose={() => setNaming(null)} onSaved={(message) => { setNaming(null); toast(message); load(); }} />}
      {assigning && <AssignProblem problem={assigning.problem} topic={assigning.topic} onClose={() => setAssigning(null)} onDone={(message) => { setAssigning(null); toast(message); load(); }} />}
      {open && <ProblemSheet problemId={open} topics={topics} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
