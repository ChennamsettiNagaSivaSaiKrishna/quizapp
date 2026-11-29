// Faculty: how each student stands on one problem, and their deadlines. The deadline is changed for
// the ticked students, or for everyone who has the problem when none are ticked.
import { CalendarClock, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Field, plural } from '../../components/ui.jsx';
import { shortDay, Tag } from '../teams/parts.jsx';

const STATES = {
  solved: ['good', 'Solved'], waiting: ['warn', 'Waiting'], rejected: ['bad', 'Sent back'], open: ['', 'Not started'],
};
const FILTERS = [['all', 'All'], ['solved', 'Solved'], ['waiting', 'Waiting'], ['rejected', 'Sent back'], ['open', 'Not started'], ['overdue', 'Overdue']];
const matches = (student, filter) => filter === 'all' || (filter === 'overdue' ? student.overdue : student.status === filter);

/** `onDeadline(body)` and `onTakeBack(id)` do the work; the list is then loaded again by the caller. */
export function ProblemStatus({ students, busy, onDeadline, onTakeBack }) {
  const [filter, setFilter] = useState('all');
  const [ticked, setTicked] = useState(() => new Set());
  const dues = new Set(students.map((s) => s.due));
  const [due, setDue] = useState(dues.size === 1 ? [...dues][0] ?? '' : '');

  const chosen = students.filter((s) => ticked.has(s.id)).map((s) => s.id);
  const target = chosen.length ? `${chosen.length} ticked` : `all ${students.length}`;
  const apply = (value) => onDeadline({ due: value, ...(chosen.length ? { studentIds: chosen } : {}) });
  const tick = (id) => setTicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const shown = students.filter((s) => matches(s, filter));

  if (!students.length) return <p className="ex-note">Nobody has this problem yet.</p>;
  return (
    <>
      <h3 className="tm-sub">Status: {plural(students.length, 'student')}</h3>
      <div className="chips-row cd-wrap" role="group" aria-label="Which students">
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" className="fchip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}<b>{students.filter((s) => matches(s, id)).length}</b></button>
        ))}
      </div>
      <div className="tm-box cd-deadline">
        <Field label="Deadline"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <button type="button" className="btn btn-primary btn-sm clay" disabled={busy || !due} onClick={() => apply(due)}><CalendarClock aria-hidden="true" />Set for {target}</button>
        <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => window.confirm(`Remove the deadline for ${target}?`) && apply(null)}>Remove deadline</button>
      </div>
      <ul className="tm-thread">
        {shown.map((student) => {
          const [kind, label] = STATES[student.status] ?? STATES.open;
          return (
            <li key={student.id} className="tm-box cd-student">
              <input type="checkbox" checked={ticked.has(student.id)} onChange={() => tick(student.id)} aria-label={`Tick ${student.name}`} />
              <span>
                {student.name}
                <small>{[student.regId, student.team, student.due ? `due ${shortDay(student.due)}` : 'no deadline'].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="tm-flags">
                <Tag kind={kind}>{label}</Tag>
                {student.late && <Tag kind="warn">Late</Tag>}
                {student.overdue && <Tag kind="bad">Overdue</Tag>}
              </span>
              <button type="button" className="icon-btn danger" disabled={busy} onClick={() => onTakeBack(student.id)} aria-label={`Take it back from ${student.name}`}><Trash2 /></button>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="ex-note">Nobody here.</p>}
    </>
  );
}
