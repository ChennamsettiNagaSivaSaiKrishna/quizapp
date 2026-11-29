// Connect a Codeforces name, once: a compile error sent to the asked problem shows the account is yours.
import { Check, ExternalLink, Link2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';

export function Connect({ handle, onClose, onSaved }) {
  const [name, setName] = useState(handle?.name ?? '');
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const challenge = !again && handle && !handle.verified ? handle.challenge : null;

  const run = async (path, options) => {
    setBusy(true);
    setError('');
    try {
      const next = await api(path, options);
      onSaved(next);
      setAgain(false);
      if (next.handle?.verified) onClose();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const start = (event) => {
    event.preventDefault();
    if (!name.trim()) return setError('Enter your Codeforces name');
    return run('/practice/handle', { method: 'POST', body: { handle: name } });
  };

  return (
    <Sheet title="Connect Codeforces" onClose={onClose} busy={busy}>
      {challenge ? (
        <>
          <p className="tm-text">
            To show that <strong>{handle.name}</strong> is yours: within 10 minutes, send any code that does <strong>not compile</strong> to problem <strong>{challenge.problem}</strong>.
            When Codeforces shows “Compilation error”, press Check.
          </p>
          <ErrorNote>{error}</ErrorNote>
          <div className="tm-actions">
            <a className="btn btn-soft btn-sm" href={challenge.url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Open problem {challenge.problem}</a>
            <button type="button" className="btn btn-primary btn-sm clay" disabled={busy} onClick={() => run('/practice/handle/verify', { method: 'POST' })}><Check aria-hidden="true" />{busy ? 'Checking…' : 'Check'}</button>
            <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => { setError(''); setAgain(true); }}>Use another name</button>
          </div>
        </>
      ) : (
        <form className="form" onSubmit={start} noValidate>
          <Field label="Your Codeforces name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="off" spellCheck="false" /></Field>
          <p className="ex-note">Only this name is sent to Codeforces, to read your public submissions.</p>
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" className="btn btn-primary btn-sm clay self-start" disabled={busy}><Link2 aria-hidden="true" />Continue</button>
        </form>
      )}
    </Sheet>
  );
}
