// One section: its students, its teams and its ranking.
import { ArrowLeft, Pencil, Plus, Trash2, Trophy, UserMinus, Users, UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { initials } from '../../avatar/Avatar.jsx';
import { RowMenu } from '../../components/Menu.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useToast } from '../../components/ui.jsx';
import { RankRow } from '../rewards/RankRow.jsx';
import { ExportRanking, standingDetail } from '../rewards/Standings.jsx';
import { LoadMore, useRanked } from '../rewards/useRanked.jsx';
import { Bar } from '../teams/parts.jsx';
import { TeamForm } from '../teams/TeamForm.jsx';
import { AddStudents } from './AddStudents.jsx';
import { SectionForm } from './SectionForm.jsx';

/** Says what removing someone does before doing it. */
function RemoveStudent({ section, student, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await api(`/classes/sections/${section.id}/students/${student.id}`, { method: 'DELETE' }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Sheet title={`Remove ${student.name}?`} onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={run}>
        <p>They stay in year {section.year} with no section. Their account, points and results are kept.</p>
        {student.team && <p><strong>They also leave {student.team.name}{student.team.lead ? ', which will need a new lead' : ''}.</strong> Their unfinished tasks go back to “Not assigned”.</p>}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-danger clay" disabled={busy}>{busy ? 'Working…' : 'Remove from section'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

function Ranking({ section }) {
  const { data, error, more, hasMore } = useRanked(`/leaderboard?section=${section.id}`);
  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>;
  if (!data.total) return <EmptyState icon={Trophy} title="No rankings yet">Students appear here once they earn points.</EmptyState>;
  return (
    <>
      <ul className="rw-list">
        {data.items.map((item) => <RankRow key={item.id} row={item} points={`${item.xp.toLocaleString('en-IN')} XP`} detail={standingDetail(item)} />)}
      </ul>
      <LoadMore hasMore={hasMore} more={more} shown={data.items.length} />
    </>
  );
}

export function SectionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = ['teams', 'ranking'].includes(params.get('tab')) ? params.get('tab') : 'students';
  const [data, setData] = useState(null);
  const [sheet, setSheet] = useState(null); // { type, student? }
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/classes/sections/${id}`).then(setData).catch((err) => setError(err.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  const back = <Link className="cl-back" to="/faculty/classes"><ArrowLeft aria-hidden="true" />Classes</Link>;
  if (!data) {
    return (
      <>
        {back}
        <PageHeader title="Section" />
        <ErrorNote>{error}</ErrorNote>
        {!error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      </>
    );
  }

  const { section, students, teams } = data;
  const without = students.filter((student) => !student.team).length;
  const close = () => setSheet(null);

  const removeSection = async () => {
    if (!window.confirm(`Remove ${section.label}?`)) return;
    setError('');
    try {
      await api(`/classes/sections/${section.id}`, { method: 'DELETE' });
      toast(`Removed Section ${section.name}`);
      navigate('/faculty/classes', { replace: true });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      {back}
      <PageHeader
        eyebrow={[section.semester ? `Semester ${section.semester}` : 'Annual', plural(students.length, 'student')].join(' · ')}
        title={section.label}
        action={(
          <div className="cl-actions">
            <RowMenu label={`Actions for ${section.label}`} className="icon-btn neu" items={[
              { text: 'Rename', icon: Pencil, onSelect: () => setSheet({ type: 'rename' }) },
              { text: 'Remove section', icon: Trash2, danger: true, onSelect: removeSection },
            ]} />
            {tab === 'students' && <button type="button" className="btn btn-primary clay" onClick={() => setSheet({ type: 'add' })}><Plus aria-hidden="true" />Add students</button>}
            {tab === 'teams' && <button type="button" className="btn btn-primary clay" onClick={() => setSheet({ type: 'team' })} disabled={!students.length}><Plus aria-hidden="true" />New team</button>}
            {tab === 'ranking' && <ExportRanking section={String(section.id)} sectionText={section.label} onError={setError} />}
          </div>
        )}
      />
      <div className="tabs neu-in" role="tablist" aria-label="In this section">
        {[['students', `Students · ${students.length}`], ['teams', `Teams · ${teams.length}`], ['ranking', 'Leaderboard']].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setParams(key === 'students' ? {} : { tab: key }, { replace: true })}>{label}</button>
        ))}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {tab === 'ranking' && <Ranking section={section} />}

      {tab === 'students' && !students.length && <EmptyState icon={Users} title="No students yet">Add students of year {section.year} to this section.</EmptyState>}
      {tab === 'students' && students.length > 0 && (
        <section className="panel neu cl-panel" aria-label="Students">
          <ul className="cl-list">
            {students.map((student) => (
              <li key={student.id}>
                <span className="avatar clay small" aria-hidden="true">{initials(student.name)}</span>
                <div>
                  <strong>{student.name}</strong>
                  <small>{student.regId} · {student.team ? `${student.team.name}${student.team.lead ? ', lead' : ''}` : 'No team'}{student.active ? '' : ' · switched off'}</small>
                </div>
                <RowMenu label={`Actions for ${student.name}`} items={[{ text: 'Remove from section', icon: UserMinus, danger: true, onSelect: () => setSheet({ type: 'remove', student }) }]} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'teams' && !teams.length && <EmptyState icon={UsersRound} title="No teams yet">{students.length ? 'Make a team from this section’s students.' : 'Add students first, then make teams from them.'}</EmptyState>}
      {tab === 'teams' && teams.length > 0 && (
        <ul className="tm-grid">
          {teams.map((team) => (
            <li key={team.id}>
              <Link className="tm-card clay" to={`/faculty/teams/${team.id}`}>
                <span className="tm-top"><strong>{team.name}</strong><small>{plural(team.members, 'member')}</small></span>
                <span className="tm-meta">{team.project || 'No project title'}</span>
                <Bar done={team.done} total={team.total} label={`${team.name}: tasks done`} />
                <small>{team.done} of {plural(team.total, 'task')} done · Lead: {team.leadName ?? 'none'}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {tab === 'teams' && without > 0 && (
        <p className="cl-note">{plural(without, 'student')} in this section {without === 1 ? 'is' : 'are'} not in a team. Only students of {section.label} can join these teams.</p>
      )}

      {sheet?.type === 'add' && <AddStudents section={section} onClose={close} onDone={(message) => { close(); toast(message); load(); }} />}
      {sheet?.type === 'remove' && <RemoveStudent section={section} student={sheet.student} onClose={close} onDone={(next) => { close(); toast(`Removed ${sheet.student.name}`); setData(next); }} />}
      {sheet?.type === 'rename' && <SectionForm section={section} onClose={close} onSaved={(saved) => { close(); toast(`Renamed to Section ${saved.name}`); load(); }} />}
      {sheet?.type === 'team' && <TeamForm space={null} sectionId={section.id} onClose={close} onSaved={(space) => { toast(`Created ${space.team.name}`); navigate(`/faculty/teams/${space.team.id}`); }} />}
    </>
  );
}
