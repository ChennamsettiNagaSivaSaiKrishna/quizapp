// A team at a glance: project progress, milestones, each person's work and what is stuck.
import { Circle, CircleCheck, MessageSquare, Pencil, Plus } from 'lucide-react';
import { UserAvatar } from '../../avatar/Avatar.jsx';
import { plural } from '../../components/ui.jsx';
import { Bar, daysBetween, Flags, shortDay, STATUS, Tag } from './parts.jsx';
import { moveAction } from './TaskSheet.jsx';
import { UpdateForm } from './Updates.jsx';
import { pressMain } from '../../lib/pressMain.js';

const Stat = ({ label, children }) => <div className="rw-stat clay"><small>{label}</small>{children}</div>;
const finished = (milestone) => milestone.total > 0 && milestone.done === milestone.total;

function Stats({ space }) {
  const { progress, milestones, tasks, today, you } = space;
  const next = milestones.find((m) => !finished(m) && m.due);
  const left = next && daysBetween(today, next.due);
  const open = tasks.filter((task) => task.mine && task.status !== 'done');
  return (
    <div className="rw-stats">
      <Stat label="Project">
        <b>{progress.total ? Math.round((progress.done / progress.total) * 100) : 0} <span>% done</span></b>
        <Bar done={progress.done} total={progress.total} label="Project tasks done" />
        <small>{progress.done} of {plural(progress.total, 'task')}</small>
      </Stat>
      <Stat label="Next milestone">
        {next ? <b>{Math.abs(left)} <span>{Math.abs(left) === 1 ? 'day' : 'days'} {left < 0 ? 'late' : 'left'}</span></b> : <b>–</b>}
        <small>{next ? `${next.title} · ${next.done} of ${plural(next.total, 'task')}` : 'No milestone with a date ahead'}</small>
      </Stat>
      {you.manage ? (
        <Stat label="Needs you">
          <b>{progress.review} <span>to review</span></b>
          <small>{progress.blocked} blocked, {progress.overdue} overdue</small>
        </Stat>
      ) : (
        <Stat label="Your tasks">
          <b>{open.length} <span>open</span></b>
          <small>{open.filter((task) => task.overdue).length} overdue, {open.filter((task) => task.status === 'review').length} in review</small>
        </Stat>
      )}
    </div>
  );
}

/** The person's own tasks, with the next step on a button. */
function MyTasks({ space, onOpen, onMove }) {
  const mine = space.tasks.filter((task) => task.mine);
  const open = mine.filter((task) => task.status !== 'done');
  const shown = [...open, ...mine.filter((task) => task.status === 'done').slice(0, 2)];
  return (
    <section className="panel clay tm-panel" aria-labelledby="mine-heading">
      <h2 id="mine-heading">My tasks</h2>
      {!shown.length && <p className="ex-note">Nothing is assigned to you yet.</p>}
      {shown.map((task) => {
        // The step forward: start, then hand in. Anything else is in the task itself.
        const to = task.status === 'todo' ? 'doing' : task.status === 'doing' ? (task.moves.includes('done') ? 'done' : 'review') : null;
        const action = to && task.moves.includes(to) ? moveAction(task, to) : null;
        const Icon = action?.icon;
        return (
          <div key={task.id} className="tm-line" data-tap onClick={pressMain}>
            {task.status === 'done' ? <CircleCheck className="done" aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <div>
              <button type="button" className="tm-link" data-main onClick={() => onOpen(task.id)}>{task.title}</button>
              <small>
                {task.status === 'done' ? 'Done' : task.overdue ? `Overdue since ${shortDay(task.due)}` : task.due ? `Due ${shortDay(task.due)}` : STATUS[task.status]}
                {task.status === 'review' ? ' · waiting for review' : ''}
                {task.blocked ? ' · blocked' : ''}
              </small>
            </div>
            {action && (
              <button type="button" className="btn btn-soft btn-sm" onClick={() => (action.ask ? onOpen(task.id) : onMove(task.id, to))} aria-label={`${action.label}: ${task.title}`}>
                <Icon aria-hidden="true" />{action.label}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** Trouble first; otherwise when they last posted, otherwise how their tasks stand. */
function MemberFlags({ member }) {
  const blocked = member.blocked || (member.weekBlocked ? 1 : 0);
  const days = member.updatedDaysAgo;
  if (!blocked && !member.overdue && !member.review && days !== null) {
    return (
      <div className="tm-flags">
        <Tag kind={days === 0 ? 'good' : days > 7 ? 'warn' : ''}>{days === 0 ? 'Updated today' : `Updated ${days} d ago`}</Tag>
      </div>
    );
  }
  return <Flags {...member} blocked={blocked} />;
}

function Members({ space }) {
  return (
    <section className="panel clay tm-panel" aria-labelledby="members-heading">
      <h2 id="members-heading">Team</h2>
      {space.members.map((member) => (
        <div key={member.id} className="tm-line tm-member">
          <UserAvatar user={member} />
          <div>
            <strong>{member.name}{member.id === space.you.id ? ' (you)' : ''}</strong>
            <small>
              {member.lead ? 'Lead' : 'Member'}{space.you.role === 'faculty' ? ` · ${member.regId}` : ''}
              {member.topics.total ? ` · topics ${member.topics.learnt} of ${member.topics.total}` : ''}
            </small>
          </div>
          <div className="tm-person">
            <Bar done={member.done} total={member.total} label={`${member.name}: tasks done`} />
            <small>{member.done} of {plural(member.total, 'task')}</small>
          </div>
          <MemberFlags member={member} />
        </div>
      ))}
    </section>
  );
}

function Blocked({ space, onOpen }) {
  const stuck = space.tasks.filter((task) => task.blocked);
  const said = space.members.filter((member) => member.weekBlocked);
  if (!stuck.length && !said.length) return null;
  return (
    <section className="panel neu tm-panel" aria-labelledby="blocked-heading">
      <h2 id="blocked-heading">Blocked</h2>
      {stuck.map((task) => (
        <div key={task.id} className="tm-line">
          <div>
            <strong>{task.assigneeName ?? 'Not assigned'}: {task.blocked}</strong>
            <small>On “{task.title}”</small>
          </div>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpen(task.id)} aria-label={`Reply on ${task.title}`}><MessageSquare aria-hidden="true" />Reply</button>
        </div>
      ))}
      {said.map((member) => (
        <div key={`update-${member.id}`} className="tm-line">
          <div>
            <strong>{member.name}: {member.weekBlocked}</strong>
            <small>In this week’s update</small>
          </div>
        </div>
      ))}
    </section>
  );
}

function Milestones({ space, onMilestone }) {
  const { manage } = space.you;
  return (
    <section className="panel neu tm-panel" aria-labelledby="milestones-heading">
      <h2 id="milestones-heading">Milestones</h2>
      {!space.milestones.length && <p className="ex-note">{manage ? 'Split the project into a few dated steps.' : 'No milestones yet.'}</p>}
      {space.milestones.map((milestone) => {
        const done = finished(milestone);
        const left = milestone.due ? daysBetween(space.today, milestone.due) : null;
        return (
          <div key={milestone.id} className="tm-line tm-mile">
            {done ? <CircleCheck className="done" aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <div>
              <strong>{milestone.title}</strong>
              <small>{done ? 'Done' : milestone.due ? `Due ${shortDay(milestone.due)}` : 'No date'} · {milestone.done} of {plural(milestone.total, 'task')}</small>
            </div>
            {!done && left !== null && left < 0 && <Tag kind="warn">Late</Tag>}
            {manage && <button type="button" className="icon-btn" onClick={() => onMilestone(milestone)} aria-label={`Change ${milestone.title}`}><Pencil /></button>}
          </div>
        );
      })}
      {manage && <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => onMilestone(null)}><Plus aria-hidden="true" />Add milestone</button>}
    </section>
  );
}

export function Overview({ space, onOpen, onMove, onMilestone, onSaved }) {
  const { manage, role } = space.you;
  return (
    <>
      <Stats space={space} />
      <div className="tm-two">
        <div className="tm-stack">
          {role !== 'faculty' && (!manage || space.tasks.some((task) => task.mine)) && <MyTasks space={space} onOpen={onOpen} onMove={onMove} />}
          <Members space={space} />
          <Blocked space={space} onOpen={onOpen} />
        </div>
        <div className="tm-stack">
          {role === 'member' && <UpdateForm space={space} onSaved={onSaved} />}
          <Milestones space={space} onMilestone={onMilestone} />
        </div>
      </div>
    </>
  );
}
