// Faculty inside one team: the same screen the team sees, plus editing and removing the team.
import { ChevronLeft, ListPlus, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useToast } from '../../components/ui.jsx';
import { TaskUpload } from './TaskUpload.jsx';
import { TeamForm } from './TeamForm.jsx';
import { useWorkspace, Workspace } from './Workspace.jsx';

export function TeamDetail() {
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const state = useWorkspace(`/workspace/${id}`);
  const { space, error, setError, setSpace, load } = state;
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);

  const remove = async () => {
    if (!window.confirm(`Remove ${space.team.name}? Its ${plural(space.tasks.length, 'task')}, milestones, topics, resources, files and updates are erased. This cannot be undone.`)) return;
    try {
      await api(`/teams/${space.team.id}`, { method: 'DELETE' });
      toast(`Removed ${space.team.name}`);
      navigate('/faculty/teams', { replace: true });
    } catch (err) {
      setError(err.message);
    }
  };

  const back = <Link className="back" to="/faculty/teams"><ChevronLeft aria-hidden="true" />Teams</Link>;
  if (!space) {
    return (
      <>
        {back}
        <PageHeader title="Team" />
        <ErrorNote>{error}</ErrorNote>
        {!error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      </>
    );
  }

  const lead = space.members.find((m) => m.lead);
  return (
    <>
      {back}
      <Workspace
        {...state}
        eyebrow={[space.team.section?.label, space.team.project, lead ? `Lead: ${lead.name}` : 'No lead: edit the team to choose one'].filter(Boolean).join(' · ')}
        actions={(
          <>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setUploading(true)}><ListPlus aria-hidden="true" />Upload tasks</button>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setEditing(true)}><Pencil aria-hidden="true" />Edit team</button>
            <button type="button" className="btn btn-soft btn-sm danger" onClick={remove}><Trash2 aria-hidden="true" />Remove</button>
          </>
        )}
      />
      {uploading && <TaskUpload team={{ id: space.team.id, name: space.team.name }} onClose={() => setUploading(false)} onAdded={load} />}
      {editing && <TeamForm space={space} onClose={() => setEditing(false)} onSaved={(next) => { setSpace(next); setEditing(false); toast('Team saved'); }} />}
    </>
  );
}
