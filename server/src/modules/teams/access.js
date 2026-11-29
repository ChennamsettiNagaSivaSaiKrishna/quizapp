// Who may look at a team, and who runs it. Every team route goes through here.
import { HttpError } from '../../lib/httpError.js';

/** A student who is not in a team cannot tell that it exists. */
export function teamAccess(model) {
  return async function access(user, teamId) {
    const team = await model.find(teamId);
    const missing = () => new HttpError(404, 'not_found', 'Team not found');
    if (!team) throw missing();
    if (user.role === 'faculty') return { team, role: 'faculty', manage: true };
    if ((await model.teamOf(user.id)) !== team.id) throw missing();
    const manage = team.leadId === user.id;
    return { team, role: manage ? 'lead' : 'member', manage };
  };
}
