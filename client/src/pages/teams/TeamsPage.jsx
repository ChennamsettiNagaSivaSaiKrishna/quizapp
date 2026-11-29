// Faculty: every team with its progress, making teams by hand or from a sheet, and export.
import { ChevronDown, Download, ListPlus, Plus, Upload, UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useToast } from '../../components/ui.jsx';
import { formatItems } from '../results/ResultsButton.jsx';
import { Bar, Flags } from './parts.jsx';
import { TaskUpload } from './TaskUpload.jsx';
import { TeamForm } from './TeamForm.jsx';
import { downloadTeams } from './teamsFile.js';
import { TeamUpload } from './TeamUpload.jsx';

const needsLook = (team) => team.blocked > 0 || team.overdue > 0 || team.quietDays > 0 || !team.lead;

function Export({ onError }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const download = async (format) => {
    setBusy(true);
    onError('');
    try {
      await downloadTeams((await api('/teams/report')).rows, format);
      toast('Teams downloaded');
    } catch (error) {
      onError(error.status === undefined ? 'The file could not be made. Try another format.' : error.message);
    }
    setBusy(false);
  };
  return (
    <span className="split">
      <button type="button" className="btn btn-soft btn-sm" onClick={() => download('xlsx')} disabled={busy} aria-label="Export the teams to Excel">
        <Download aria-hidden="true" />{busy ? 'Preparing…' : 'Export'}
      </button>
      <RowMenu label="Choose a teams format" className="btn btn-soft btn-sm" disabled={busy} items={formatItems(download)}>
        <ChevronDown aria-hidden="true" />
      </RowMenu>
    </span>
  );
}

export function TeamsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [only, setOnly] = useState('all');
  const [open, setOpen] = useState(null); // 'new', 'upload' or 'tasks'
  const [error, setError] = useState('');

  const load = useCallback(() => api('/teams').then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const attention = data?.items.filter(needsLook) ?? [];
  const shown = only === 'all' ? data?.items ?? [] : attention;

  return (
    <>
      <PageHeader
        eyebrow={data ? `${plural(data.items.length, 'team')} · ${plural(data.students, 'student')} · ${data.unassigned} not in a team` : 'Faculty'}
        title="Teams"
        action={(
          <div className="tm-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setOpen('upload')}><Upload aria-hidden="true" />Upload teams</button>
            {data?.items.length > 0 && <button type="button" className="btn btn-soft btn-sm" onClick={() => setOpen('tasks')}><ListPlus aria-hidden="true" />Upload tasks</button>}
            {data?.items.length > 0 && <Export onError={setError} />}
            <button type="button" className="btn btn-primary btn-sm clay" onClick={() => setOpen('new')}><Plus aria-hidden="true" />New team</button>
          </div>
        )}
      />
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && !data.items.length && (
        <EmptyState icon={UsersRound} title="No teams yet">Make a team here, or upload all your teams from a sheet.</EmptyState>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="chips-row" role="group" aria-label="Which teams">
            <button type="button" className="fchip" aria-pressed={only === 'all'} onClick={() => setOnly('all')}>All<b>{data.items.length}</b></button>
            <button type="button" className="fchip" aria-pressed={only === 'attention'} onClick={() => setOnly('attention')}>Needs attention<b>{attention.length}</b></button>
          </div>
          {!shown.length && <p className="ex-note">Every team is on track.</p>}
          <ul className="tm-grid">
            {shown.map((team) => (
              <li key={team.id}>
                <Link className="tm-card clay" to={`/faculty/teams/${team.id}`}>
                  <span className="tm-top"><strong>{team.name}</strong><small>{plural(team.members, 'member')}</small></span>
                  <span className="tm-meta">{[team.section ? `Year ${team.section.year} · ${team.section.name}` : data.sections.length ? 'No section' : '', team.project || 'No project title'].filter(Boolean).join(' · ')}</span>
                  <Bar done={team.done} total={team.total} label={`${team.name}: tasks done`} />
                  <small>{team.done} of {plural(team.total, 'task')} done · Lead: {team.lead?.name ?? 'none'}</small>
                  <Flags {...team} />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {open === 'new' && <TeamForm space={null} onClose={() => setOpen(null)} onSaved={(space) => { toast(`Created ${space.team.name}`); navigate(`/faculty/teams/${space.team.id}`); }} />}
      {open === 'tasks' && <TaskUpload onClose={() => setOpen(null)} onAdded={load} />}
      {open === 'upload' && <TeamUpload onClose={() => setOpen(null)} onDone={(message) => { setOpen(null); toast(message); load(); }} />}
    </>
  );
}
