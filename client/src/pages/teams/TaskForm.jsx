// Assign a new task, or change one.
import { Send } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';

export function TaskForm({ space, task = null, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: task?.title ?? '',
    details: task?.details ?? '',
    assigneeId: task?.assigneeId ?? '',
    milestoneId: task?.milestoneId ?? '',
    due: task?.due ?? '',
    priority: task?.priority ?? 'normal',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((now) => ({ ...now, [key]: e.target.value }));
  const restarts = task && task.status !== 'todo' && String(task.assigneeId ?? '') !== String(form.assigneeId);

  const save = async (event) => {
    event.preventDefault();
    if (!form.title.trim()) return setError('Say what the task is');
    setBusy(true);
    setError('');
    try {
      const base = `/workspace/${space.team.id}/tasks`;
      onSaved(await api(task ? `${base}/${task.id}` : base, { method: task ? 'PATCH' : 'POST', body: form }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title={task ? 'Change task' : 'New task'} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={save} noValidate>
        <Field label="Task"><input value={form.title} onChange={set('title')} maxLength={160} /></Field>
        <label className="field">
          Details (optional)
          <textarea className="area neu-in" value={form.details} onChange={set('details')} maxLength={2000} rows={3} />
        </label>
        <Field label="Assign to">
          <select value={form.assigneeId} onChange={set('assigneeId')}>
            <option value="">Not assigned yet</option>
            {space.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.lead ? ' (lead)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Milestone">
          <select value={form.milestoneId} onChange={set('milestoneId')}>
            <option value="">None</option>
            {space.milestones.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </Field>
        <Field label="Due (optional)"><input type="date" value={form.due} onChange={set('due')} /></Field>
        <Field label="Priority">
          <select value={form.priority} onChange={set('priority')}>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </select>
        </Field>
        {restarts && <p className="ex-note">Giving it to someone else puts the task back to “To do”.</p>}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Send aria-hidden="true" />{task ? 'Save task' : 'Assign'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
