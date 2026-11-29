// Confirmations for closing, reopening, unpublishing, deleting, restoring and erasing a quiz.
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { fromLocalInput } from './format.js';

function Confirm({ title, button, danger, onClose, run, children, disabled }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await run();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Sheet title={title} onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={submit}>
        {children}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className={`btn clay ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy || disabled}>{busy ? 'Working…' : button}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

function Reopen({ quiz, onClose, onDone }) {
  const [closes, setCloses] = useState('');
  return (
    <Confirm title="Reopen this quiz" button="Reopen" onClose={onClose}
      run={async () => {
        await api(`/quizzes/${quiz.id}/reopen`, { method: 'POST', body: { closesAt: fromLocalInput(closes) } });
        onDone('Reopened');
      }}>
      <Field label="New last date and time (optional)"><input type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} /></Field>
      <p className="eyebrow">Leave empty to keep it open until you close it.</p>
    </Confirm>
  );
}

function Erase({ quiz, onClose, onDone }) {
  const [typed, setTyped] = useState('');
  const [facts, setFacts] = useState(null);
  useEffect(() => {
    api(`/quizzes/${quiz.id}/purge`).then(setFacts).catch(() => setFacts({}));
  }, [quiz.id]);
  return (
    <Confirm title="Erase forever?" button="Erase forever" danger onClose={onClose} disabled={typed !== 'DELETE' || !facts}
      run={async () => {
        await api(`/quizzes/${quiz.id}/purge`, { method: 'POST', body: { confirm: typed } });
        onDone('Erased');
      }}>
      <p><strong>
        {facts ? `This erases ${quiz.title}: ${plural(facts.questions ?? 0, 'question')}, ${plural(facts.attempts ?? 0, 'attempt')} and ${plural(facts.photos ?? 0, 'photo')}.` : 'Checking what would be erased…'}
      </strong></p>
      <p>It cannot be undone.</p>
      <Field label="Type DELETE to confirm"><input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck="false" placeholder="DELETE" /></Field>
    </Confirm>
  );
}

const SIMPLE = {
  close: {
    title: 'Close this quiz?', button: 'Close quiz', method: 'POST', path: '/close', done: 'Closed',
    note: (quiz) => `No one can start it from now.${quiz.takingNow ? ` ${plural(quiz.takingNow, 'student')} taking it right now can still finish.` : ''}`,
  },
  unpublish: { title: 'Unpublish this quiz?', button: 'Unpublish', method: 'POST', path: '/unpublish', done: 'Moved back to drafts', note: () => 'It goes back to a draft and students stop seeing it.' },
  delete: { title: 'Delete this quiz?', button: 'Delete quiz', method: 'DELETE', path: '', danger: true, done: 'Deleted', note: () => 'Students stop seeing it. An attempt already in progress may finish. You can restore it from the Deleted tab.' },
  restore: { title: 'Restore this quiz?', button: 'Restore as draft', method: 'POST', path: '/restore', done: 'Restored as a draft', note: () => 'It comes back as a draft. Students see it only after you publish it.' },
};

export function QuizAction({ type, quiz, onClose, onDone }) {
  if (type === 'reopen') return <Reopen quiz={quiz} onClose={onClose} onDone={onDone} />;
  if (type === 'purge') return <Erase quiz={quiz} onClose={onClose} onDone={onDone} />;
  const spec = SIMPLE[type];
  return (
    <Confirm title={spec.title} button={spec.button} danger={spec.danger} onClose={onClose}
      run={async () => {
        await api(`/quizzes/${quiz.id}${spec.path}`, { method: spec.method });
        onDone(spec.done);
      }}>
      <p><strong>{quiz.title}</strong></p>
      <p>{spec.note(quiz)}</p>
    </Confirm>
  );
}
