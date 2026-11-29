// Add a section, or rename one.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';

/** `section` to rename it; otherwise a new one, in `year` when it was started from a year. */
export function SectionForm({ section, year: from, onClose, onSaved }) {
  const [year, setYear] = useState(section?.year ?? from ?? '');
  const [name, setName] = useState(section?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    if (!year) return setError('Choose a year');
    if (!name.trim()) return setError('Give the section a name');
    setBusy(true);
    setError('');
    try {
      const saved = await api(section ? `/classes/sections/${section.id}` : '/classes/sections', {
        method: section ? 'PATCH' : 'POST',
        body: section ? { name } : { year: Number(year), name },
      });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title={section ? 'Rename section' : 'Add section'} onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={save} noValidate>
        {!section && (
          <Field label="Year">
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">Choose the year</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n}</option>)}
            </select>
          </Field>
        )}
        <Field label="Section name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="A" autoComplete="off" /></Field>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}>{busy ? 'Saving…' : section ? 'Save name' : 'Add section'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
