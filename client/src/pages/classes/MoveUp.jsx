// The end of a year: shows what moving up will do, then does it.
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';

export function MoveUp({ year, onClose, onDone }) {
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = `/classes/years/${year}/move-up`;

  useEffect(() => {
    api(path, { method: 'POST', body: { dryRun: true } }).then(setPlan).catch((err) => setError(err.message));
  }, [path]);

  const last = plan && !plan.to;
  const students = plan ? plural(plan.students, 'student') : '';

  const run = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      // The server refuses if the number has changed since this was shown.
      const done = await api(path, { method: 'POST', body: { expect: plan.students } });
      onDone(done.to ? `Moved ${plural(done.students, 'student')} to year ${done.to}` : `Switched off ${plural(done.students, 'student')} of year ${year}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={last ? `Finish year ${year}` : 'Move up a year'} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={run}>
        {!plan && !error && <p className="muted" role="status">Looking…</p>}
        {plan && (
          <>
            <p>{last ? `Year ${year} is the last year.` : `Year ${year} moves to year ${plan.to}.`} Nothing changes until you confirm.</p>
            {plan.blocked && <ErrorNote>{plan.blocked}</ErrorNote>}
            <ul className="cl-list">
              {plan.sections.map((section) => (
                <li key={section.name}>
                  <div>
                    <strong>Year {year} · Section {section.name}{plan.to ? ` → Year ${plan.to} · Section ${section.name}` : ''}</strong>
                    <small>{plural(section.students, 'student')} and {plural(section.teams, 'team')}</small>
                  </div>
                </li>
              ))}
              {plan.unplaced > 0 && (
                <li><div><strong>No section</strong><small>{plural(plan.unplaced, 'student')}</small></div></li>
              )}
            </ul>
            {last ? (
              <p className="cl-note">
                {students} will be switched off and can no longer sign in. Nothing is erased: their points and results are kept.
                The year’s sections are removed, and its teams stay in the list without one.
              </p>
            ) : (
              <p className="cl-note">
                Points, badges and quiz history stay with each student. Quizzes set for year {year} stay with year {year}, not with these students.
              </p>
            )}
            <p className="cl-note">There is no undo button.</p>
          </>
        )}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className={`btn clay ${last ? 'btn-danger' : 'btn-primary'}`} disabled={busy || !plan || Boolean(plan.blocked)}>
            {busy ? 'Working…' : last ? `Switch off ${students}` : plan ? `Move ${students}` : 'Move'}
          </button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
