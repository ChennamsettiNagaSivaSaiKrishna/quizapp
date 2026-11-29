// Faculty: a new, later deadline for some late work. Extending approves nothing: the work is on time again
// and goes through the ordinary check.
import { CalendarClock } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';

/** `items` are review rows ({ problemId, userId, name, title }). */
export function ExtendSheet({ items, onClose, onDone }) {
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    if (!due) return setError('Choose the new deadline');
    setBusy(true);
    setError('');
    try {
      const body = { due, items: items.map(({ problemId, userId }) => ({ problemId, userId })) };
      const result = await api('/coding/deadlines', { method: 'POST', body });
      onDone(`Extended the deadline for ${plural(result.changed, 'student')}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title="Extend deadline" onClose={onClose} busy={busy}>
      <form className="form" onSubmit={save} noValidate>
        <p className="cd-note">{items.length === 1 ? `${items[0].name} · ${items[0].title}` : plural(items.length, 'student')}</p>
        <Field label="New deadline"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} autoFocus /></Field>
        <p className="ex-note">This approves nothing. The work is on time again and is checked as usual; anything sent back can be sent again by then.</p>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><CalendarClock aria-hidden="true" />Extend</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
