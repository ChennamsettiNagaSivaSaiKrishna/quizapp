// Removing photos by hand. Scores and timelines stay.
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { size } from './format.js';

export function ClearPhotos({ quiz, onClose, onDone }) {
  const [which, setWhich] = useState('7');
  const [found, setFound] = useState(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const filter = which === 'all' ? {} : which === 'quiz' ? { quizId: quiz.id } : { olderThanDays: Number(which) };

  useEffect(() => {
    setFound(null);
    setError('');
    api(`/proctoring/photos/count?${new URLSearchParams(filter)}`).then(setFound).catch((err) => setError(err.message));
  }, [which]); // eslint-disable-line react-hooks/exhaustive-deps

  const clear = async () => {
    setBusy(true);
    setError('');
    try {
      const { removed } = await api('/proctoring/photos/clear', { method: 'POST', body: { ...filter, confirm: typed } });
      onDone(`Removed ${plural(removed, 'photo')}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title="Clear photos?" center onClose={onClose} busy={busy}>
      <div className="form">
        <Field label="Which photos">
          <select value={which} onChange={(e) => setWhich(e.target.value)}>
            <option value="7">Older than 7 days</option>
            <option value="14">Older than 14 days</option>
            {quiz?.photos > 0 && <option value="quiz">Only: {quiz.title}</option>}
            <option value="all">All photos</option>
          </select>
        </Field>
        {found && (found.count
          ? <p><strong>This removes {plural(found.count, 'photo')} ({size(found.bytes)}).</strong> Timelines and scores stay. It cannot be undone, so back them up first if you need them.</p>
          : <p>No photos match.</p>)}
        <Field label="Type DELETE to confirm">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />
        </Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <SheetActions onCancel={onClose} busy={busy}>
        <button type="button" className="btn btn-danger clay" onClick={clear} disabled={busy || typed !== 'DELETE' || !found?.count}>
          {busy ? 'Removing…' : found?.count ? `Remove ${plural(found.count, 'photo')}` : 'Remove'}
        </button>
      </SheetActions>
    </Sheet>
  );
}
