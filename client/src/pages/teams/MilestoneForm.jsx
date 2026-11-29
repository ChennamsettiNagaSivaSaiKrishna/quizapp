// Add, change or remove a milestone. Removing one keeps its tasks.
import { Check, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';

export function MilestoneForm({ teamId, milestone = null, onClose, onSaved }) {
  const [title, setTitle] = useState(milestone?.title ?? '');
  const [due, setDue] = useState(milestone?.due ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = `/workspace/${teamId}/milestones${milestone ? `/${milestone.id}` : ''}`;

  const send = async (method, body) => {
    setBusy(true);
    setError('');
    try {
      onSaved(await api(url, { method, body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const save = (event) => {
    event.preventDefault();
    if (!title.trim()) return setError('Name the milestone');
    return send(milestone ? 'PATCH' : 'POST', { title, due });
  };

  return (
    <Sheet title={milestone ? 'Change milestone' : 'New milestone'} onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={save} noValidate>
        <Field label="Milestone"><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field>
        <Field label="Due (optional)"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <ErrorNote>{error}</ErrorNote>
        {milestone && (
          <button type="button" className="btn btn-soft btn-sm self-start danger" disabled={busy}
            onClick={() => window.confirm('Remove this milestone? Its tasks stay.') && send('DELETE')}>
            <Trash2 aria-hidden="true" />Remove milestone
          </button>
        )}
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Check aria-hidden="true" />Save</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
