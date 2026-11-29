// One task: what it is, where it stands, moving it along, being blocked, and the talk about it.
// Which buttons show comes from the server's list of allowed moves.
import { Check, OctagonAlert, Pencil, Play, Send, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote } from '../../components/ui.jsx';
import { when } from '../quizzes/format.js';
import { shortDay, STATUS, Tag } from './parts.jsx';
import { TaskForm } from './TaskForm.jsx';

/** The button for each move, as this person would say it. */
export function moveAction(task, to) {
  if (to === 'done') return { label: 'Mark done', icon: Check, primary: true };
  if (to === 'review') return { label: 'Send for review', icon: Send, primary: true, ask: { label: 'Note for the reviewer (optional)' } };
  if (to === 'todo') return { label: 'Move to To do', icon: Undo2 };
  // The rest lead to "Doing".
  if (task.status === 'todo') return { label: 'Start', icon: Play };
  if (task.mine) return { label: task.status === 'done' ? 'Reopen' : 'Take back', icon: Undo2 };
  return { label: task.status === 'done' ? 'Reopen' : 'Send back', icon: Undo2, ask: { label: 'What needs changing', required: true } };
}

const KIND = { back: 'sent it back', blocked: 'is blocked' };

export function TaskSheet({ space, taskId, onClose, onChanged }) {
  const base = `/workspace/${space.team.id}/tasks/${taskId}`;
  const [task, setTask] = useState(null);
  const [asking, setAsking] = useState(null); // { to, label, required } or { block: true }
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api(base).then(setTask).catch((err) => setError(err.message));
  }, [base]);

  const run = async (path, body, method = 'POST') => {
    setBusy(true);
    setError('');
    try {
      const next = await api(`${base}${path}`, { method, body });
      setTask(next);
      setAsking(null);
      setNote('');
      onChanged();
      setBusy(false);
      return true;
    } catch (err) {
      setError(err.message);
      setBusy(false);
      return false;
    }
  };

  const remove = async () => {
    if (!window.confirm('Remove this task and its comments?')) return;
    setBusy(true);
    try {
      await api(base, { method: 'DELETE' });
      onChanged();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const ask = (value) => {
    setError('');
    setNote('');
    setAsking(value);
  };
  const confirm = (event) => {
    event.preventDefault();
    if ((asking.required || asking.block) && !note.trim()) return setError(asking.block ? 'Say what is blocking you' : 'Give a short reason');
    return asking.block ? run('/block', { reason: note }) : run('/move', { to: asking.to, note });
  };
  const say = async (event) => {
    event.preventDefault();
    if (comment.trim() && (await run('/comments', { body: comment }))) setComment('');
  };

  if (editing) {
    return <TaskForm space={space} task={task} onClose={() => setEditing(false)} onSaved={(next) => { setTask(next); setEditing(false); onChanged(); }} />;
  }

  const open = task && (task.status === 'todo' || task.status === 'doing');
  const milestone = task && space.milestones.find((m) => m.id === task.milestoneId);

  return (
    <Sheet title={task?.title ?? 'Task'} onClose={onClose} busy={busy}>
      {!task && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {task && (
        <>
          <div className="tm-flags">
            <Tag kind={task.status === 'done' ? 'good' : task.status === 'review' ? 'info' : ''}>{STATUS[task.status]}</Tag>
            {task.blocked && <Tag kind="bad" icon={OctagonAlert}>Blocked</Tag>}
            {task.overdue && <Tag kind="warn">Overdue</Tag>}
            {task.priority !== 'normal' && <Tag>{task.priority === 'high' ? 'High' : 'Low'} priority</Tag>}
          </div>
          <p className="ex-note">
            {task.assigneeName ?? 'Not assigned'}
            {task.due ? ` · due ${shortDay(task.due)}` : ''}
            {milestone ? ` · ${milestone.title}` : ''}
            {task.createdByName ? ` · from ${task.createdByName}` : ''}
          </p>
          {task.details && <p className="tm-text">{task.details}</p>}
          {task.blocked && <p className="rw-note"><OctagonAlert aria-hidden="true" /><span>Blocked: {task.blocked}</span></p>}
          {task.submitNote && (task.status === 'review' || task.status === 'done') && (
            <div className="tm-box"><small>Note from {task.assigneeName ?? 'the member'}</small><p className="tm-text">{task.submitNote}</p></div>
          )}
          <ErrorNote>{error}</ErrorNote>

          {asking ? (
            <form className="form" onSubmit={confirm} noValidate>
              <label className="field">
                {asking.block ? 'What is blocking you' : asking.label}
                <textarea className="area neu-in" value={note} onChange={(e) => setNote(e.target.value)} maxLength={asking.block ? 300 : 1000} rows={3} autoFocus />
              </label>
              <div className="tm-actions">
                <button type="submit" className="btn btn-primary btn-sm clay" disabled={busy}>{asking.block ? 'Mark as blocked' : asking.button}</button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => ask(null)} disabled={busy}>Cancel</button>
              </div>
            </form>
          ) : (
            <div className="tm-actions">
              {task.moves.map((to) => {
                const action = moveAction(task, to);
                const Icon = action.icon;
                return (
                  <button key={to} type="button" className={`btn btn-sm ${action.primary ? 'btn-primary clay' : 'btn-soft'}`} disabled={busy}
                    onClick={() => (action.ask ? ask({ to, ...action.ask, button: action.label }) : run('/move', { to }))}>
                    <Icon aria-hidden="true" />{action.label}
                  </button>
                );
              })}
              {task.mine && open && !task.blocked && (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => ask({ block: true })} disabled={busy}><OctagonAlert aria-hidden="true" />I am blocked</button>
              )}
              {task.blocked && (task.mine || task.manage) && (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => run('/block', { reason: null })} disabled={busy}><Check aria-hidden="true" />No longer blocked</button>
              )}
              {task.manage && (
                <>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => setEditing(true)} disabled={busy}><Pencil aria-hidden="true" />Change</button>
                  <button type="button" className="btn btn-soft btn-sm danger" onClick={remove} disabled={busy}><Trash2 aria-hidden="true" />Remove</button>
                </>
              )}
            </div>
          )}

          <h3 className="tm-sub">Comments</h3>
          {!task.thread.length && <p className="ex-note">Nothing said yet.</p>}
          <ul className="tm-thread">
            {task.thread.map((item) => (
              <li key={item.id} className="tm-box">
                <small>{item.mine ? 'You' : item.name}{item.faculty ? ' (faculty)' : ''}{KIND[item.kind] ? ` ${KIND[item.kind]}` : ''} · {when(item.at)}</small>
                <p className="tm-text">{item.body}</p>
              </li>
            ))}
          </ul>
          <form className="tm-say" onSubmit={say}>
            <span className="input-wrap neu-in"><input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="Write a comment" aria-label="Write a comment" /></span>
            <button type="submit" className="btn btn-soft btn-sm" disabled={busy || !comment.trim()}>Post</button>
          </form>
        </>
      )}
      {!task && <ErrorNote>{error}</ErrorNote>}
    </Sheet>
  );
}
