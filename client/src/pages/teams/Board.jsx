// Tasks in four columns. On a phone one column at a time, picked with chips.
import { MessageSquare, OctagonAlert } from 'lucide-react';
import { useState } from 'react';
import { UserAvatar } from '../../avatar/Avatar.jsx';
import { shortDay, STATUS, Tag } from './parts.jsx';

const COLUMNS = Object.keys(STATUS);
const SHOWN = 30;

function Card({ task, member, onOpen }) {
  return (
    <button type="button" className="tm-task clay" onClick={() => onOpen(task.id)}>
      <strong>{task.title}</strong>
      {(task.blocked || task.overdue || task.priority === 'high') && (
        <span className="tm-flags">
          {task.blocked && <Tag kind="bad" icon={OctagonAlert}>Blocked</Tag>}
          {task.overdue && <Tag kind="warn">Overdue</Tag>}
          {task.priority === 'high' && <Tag>High</Tag>}
        </span>
      )}
      <span className="tm-top">
        <span>
          {task.due ? `Due ${shortDay(task.due)}` : 'No date'}
          {task.comments > 0 && <span className="tm-count"><MessageSquare aria-hidden="true" />{task.comments}<span className="sr-only"> comments</span></span>}
        </span>
        {member
          ? <span title={member.name}><UserAvatar user={member} /><span className="sr-only">{member.name}</span></span>
          : <span>{task.assigneeName ?? 'Not assigned'}</span>}
      </span>
    </button>
  );
}

export function Board({ space, onOpen }) {
  const [who, setWho] = useState('all');
  const [column, setColumn] = useState('todo');
  const [all, setAll] = useState(false);
  const members = new Map(space.members.map((m) => [m.id, m]));
  const mine = space.tasks.filter((task) => task.mine);
  const late = space.tasks.filter((task) => task.overdue);
  const picked = who === 'mine' ? mine : who === 'overdue' ? late : space.tasks;
  const filters = [['all', 'Everyone', space.tasks.length], ...(space.you.role === 'faculty' ? [] : [['mine', 'Mine', mine.length]]), ['overdue', 'Overdue', late.length]];

  return (
    <>
      <div className="chips-row" role="group" aria-label="Whose tasks">
        {filters.map(([id, label, count]) => (
          <button key={id} type="button" className="fchip" aria-pressed={who === id} onClick={() => setWho(id)}>{label}<b>{count}</b></button>
        ))}
      </div>
      <div className="chips-row tm-columns" role="group" aria-label="Which column">
        {COLUMNS.map((id) => (
          <button key={id} type="button" className="fchip" aria-pressed={column === id} onClick={() => setColumn(id)}>{STATUS[id]}<b>{picked.filter((task) => task.status === id).length}</b></button>
        ))}
      </div>
      <div className="tm-board">
        {COLUMNS.map((id) => {
          // The newest finished work first; long "Done" columns stay short until asked for.
          const own = picked.filter((task) => task.status === id);
          const list = id === 'done' ? [...own].sort((a, b) => new Date(b.doneAt) - new Date(a.doneAt)) : own;
          const shown = all ? list : list.slice(0, SHOWN);
          return (
            <section key={id} className={`tm-col${column === id ? ' on' : ''}`} aria-label={STATUS[id]}>
              <h2><span>{STATUS[id]}</span><span>{list.length}</span></h2>
              {shown.map((task) => <Card key={task.id} task={task} member={members.get(task.assigneeId)} onOpen={onOpen} />)}
              {list.length > shown.length && <button type="button" className="btn btn-soft btn-sm" onClick={() => setAll(true)}>Show all {list.length}</button>}
              {!list.length && <p className="ex-note">Nothing here.</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
