// A team's own screen, used by its members and by faculty. What each may do comes from the server.
import { Link2, Plus, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { PageHeader } from '../../components/Page.jsx';
import { ErrorNote, useToast } from '../../components/ui.jsx';
import { Board } from './Board.jsx';
import { Learn, TopicForm } from './Learn.jsx';
import { MilestoneForm } from './MilestoneForm.jsx';
import { Overview } from './Overview.jsx';
import { FILE_ACCEPT, LinkForm, Resources } from './Resources.jsx';
import { TaskForm } from './TaskForm.jsx';
import { TaskSheet } from './TaskSheet.jsx';
import { Updates } from './Updates.jsx';

const TABS = [['overview', 'Overview'], ['tasks', 'Tasks'], ['learn', 'Learn'], ['resources', 'Resources'], ['updates', 'Updates']];

/** Keeps a team's screen up to date: on load, after changes, and now and then while it is open. */
export function useWorkspace(path) {
  const [space, setSpace] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setSpace(await api(path));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [path]);

  useEffect(() => {
    setSpace(null);
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    return () => clearInterval(timer);
  }, [load]);

  return { space, setSpace, error, setError, load };
}

export function Workspace({ space, setSpace, load, error, setError, eyebrow, actions = null }) {
  const toast = useToast();
  const [tab, setTab] = useState('overview');
  const [openTask, setOpenTask] = useState(null);
  const [adding, setAdding] = useState(null); // 'task', 'topic' or 'link'
  const [uploading, setUploading] = useState(false);
  const [milestone, setMilestone] = useState(undefined); // undefined closed, null new
  const picker = useRef(null);
  const { manage } = space.you;

  const move = async (taskId, to) => {
    setError('');
    try {
      await api(`/workspace/${space.team.id}/tasks/${taskId}/move`, { method: 'POST', body: { to } });
    } catch (err) {
      setError(err.message);
    }
    load();
  };

  const upload = async (file) => {
    if (!file) return;
    setError('');
    if (file.size > space.storage.fileLimit) return setError('A file can be at most 5 MB');
    setUploading(true);
    try {
      setSpace(await api(`/workspace/${space.team.id}/resources/file?name=${encodeURIComponent(file.name)}`, {
        method: 'POST', body: new Blob([file], { type: 'application/octet-stream' }),
      }));
      toast(`Added ${file.name}`);
    } catch (err) {
      setError(err.message);
    }
    setUploading(false);
    return undefined;
  };

  const saved = (next) => {
    setSpace(next);
    setAdding(null);
  };

  return (
    <>
      <PageHeader
        eyebrow={eyebrow}
        title={space.team.name}
        action={(
          <div className="tm-actions">
            {actions}
            {manage && (tab === 'overview' || tab === 'tasks') && <button type="button" className="btn btn-primary btn-sm clay" onClick={() => setAdding('task')}><Plus aria-hidden="true" />Assign task</button>}
            {manage && tab === 'learn' && <button type="button" className="btn btn-primary btn-sm clay" onClick={() => setAdding('topic')}><Plus aria-hidden="true" />New topic</button>}
            {tab === 'resources' && (
              <>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setAdding('link')}><Link2 aria-hidden="true" />Add link</button>
                <button type="button" className="btn btn-primary btn-sm clay" onClick={() => picker.current.click()} disabled={uploading}><Upload aria-hidden="true" />{uploading ? 'Uploading…' : 'Upload file'}</button>
                <input ref={picker} id="team-resource" type="file" accept={FILE_ACCEPT} hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
              </>
            )}
          </div>
        )}
      />
      <div className="tabs neu-in tm-tabs" role="tablist" aria-label="Team">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setError(''); setTab(id); }}>{label}</button>
        ))}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {tab === 'overview' && <Overview space={space} onOpen={setOpenTask} onMove={move} onMilestone={setMilestone} onSaved={setSpace} />}
      {tab === 'tasks' && <Board space={space} onOpen={setOpenTask} />}
      {tab === 'learn' && <Learn space={space} onSaved={setSpace} />}
      {tab === 'resources' && <Resources space={space} onSaved={setSpace} onError={setError} />}
      {tab === 'updates' && <Updates space={space} onSaved={setSpace} />}

      {openTask && <TaskSheet space={space} taskId={openTask} onClose={() => setOpenTask(null)} onChanged={load} />}
      {adding === 'task' && <TaskForm space={space} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); load(); }} />}
      {adding === 'topic' && <TopicForm space={space} onClose={() => setAdding(null)} onSaved={saved} />}
      {adding === 'link' && <LinkForm teamId={space.team.id} onClose={() => setAdding(null)} onSaved={saved} />}
      {milestone !== undefined && (
        <MilestoneForm teamId={space.team.id} milestone={milestone} onClose={() => setMilestone(undefined)} onSaved={(next) => { setSpace(next); setMilestone(undefined); }} />
      )}
    </>
  );
}
