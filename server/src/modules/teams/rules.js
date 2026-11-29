// What a team, a task and a milestone may contain, and who may move a task where.
// Nothing here touches the database.
import * as v from '../../lib/validate.js';

export const MAX_MEMBERS = 20;
export const MAX_TASKS = 500;
export const MAX_MILESTONES = 20;
export const MAX_COMMENTS = 200;
export const MAX_UPLOAD_ROWS = 500;
export const STATUSES = ['todo', 'doing', 'review', 'done'];
const PRIORITIES = ['low', 'normal', 'high'];

/** Text that may run over several lines. Returns null when blank. */
export function longText(value, label, max, { required = false } = {}) {
  const clean = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  if (!clean) {
    if (value !== undefined && value !== null && typeof value !== 'string') throw v.bad(`${label} is not valid`);
    if (required) throw v.bad(`${label} is required`);
    return null;
  }
  if (clean.length > max) throw v.bad(`${label} is longer than ${max} characters`);
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(clean)) throw v.bad(`${label} has characters that are not allowed`);
  return clean;
}

/** A calendar day as YYYY-MM-DD, or null. */
export function day(value, label = 'Due date') {
  if (value === undefined || value === null || value === '') return null;
  const ok = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)
    && value >= '2000-01-01' && value <= '2100-12-31';
  if (!ok) throw v.bad(`${label} is not a valid date`);
  return value;
}

export function readTeam(body) {
  const name = v.text(body?.name, 'Team name', { max: 80 });
  const project = v.text(body?.project, 'Project', { max: 200, required: false }) ?? '';
  if (!Array.isArray(body?.memberIds) || !body.memberIds.length) throw v.bad('Choose at least one member');
  const memberIds = [...new Set(body.memberIds.map((item) => v.id(item, 'Member')))];
  if (memberIds.length > MAX_MEMBERS) throw v.bad(`A team can have at most ${MAX_MEMBERS} members`);
  const leadId = v.id(body.leadId, 'Team lead');
  if (!memberIds.includes(leadId)) throw v.bad('The team lead must be a member of the team');
  return { name, project, memberIds, leadId };
}

export function readTask(body) {
  const priority = body?.priority ?? 'normal';
  if (!PRIORITIES.includes(priority)) throw v.bad('Priority is not valid');
  return {
    title: v.text(body?.title, 'Task', { max: 160 }),
    details: longText(body?.details, 'Details', 2000),
    assigneeId: v.optionalId(body?.assigneeId, 'Member'),
    milestoneId: v.optionalId(body?.milestoneId, 'Milestone'),
    due: day(body?.due),
    priority,
  };
}

export const readMilestone = (body) => ({ title: v.text(body?.title, 'Milestone', { max: 120 }), due: day(body?.due) });

/**
 * The places a task can go from where it is, for someone who may be its owner,
 * a manager (team lead or faculty), both or neither.
 * "Done" means somebody who manages the team has looked.
 */
export function movesFrom(status, { owner, manage }) {
  const moves = new Set();
  if (owner) {
    if (status === 'todo') moves.add('doing').add('review');
    if (status === 'doing') moves.add('todo').add('review');
    if (status === 'review') moves.add('doing');
    // A lead's own work has nobody else in the team to check it.
    if (manage && status !== 'done') moves.add('done');
  }
  if (manage) {
    if (status === 'review') moves.add('done').add('doing');
    if (status === 'done') moves.add('doing');
  }
  moves.delete(status);
  return [...moves];
}

/** Late work: past its day and not yet handed in. */
export const isOverdue = (task, today) => Boolean(task.due) && task.due < today && (task.status === 'todo' || task.status === 'doing');
