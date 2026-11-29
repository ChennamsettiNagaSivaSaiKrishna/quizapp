// A student's own team, or a note that they are not in one.
import { UsersRound } from 'lucide-react';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote } from '../../components/ui.jsx';
import { useWorkspace, Workspace } from './Workspace.jsx';

export function MyTeam() {
  const state = useWorkspace('/my-team');
  const { space, error } = state;

  if (!space?.team) {
    return (
      <>
        <PageHeader title="My team" />
        <ErrorNote>{error}</ErrorNote>
        {!space && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
        {space && <EmptyState icon={UsersRound} title="You are not in a team yet">When your faculty puts you in a team, its tasks and progress show here.</EmptyState>}
      </>
    );
  }

  const lead = space.members.find((m) => m.lead);
  const who = space.you.role === 'lead' ? 'You are the lead' : lead ? `Lead: ${lead.name}` : 'No lead yet';
  return <Workspace {...state} eyebrow={[space.team.section?.label, space.team.project, who].filter(Boolean).join(' · ')} />;
}
