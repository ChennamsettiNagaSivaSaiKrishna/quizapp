import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural, useToast } from '../../components/ui.jsx';

function SubjectForm({ subject, onClose, onSaved }) {
  const [name, setName] = useState(subject?.name ?? '');
  const [code, setCode] = useState(subject?.code ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(subject ? `/subjects/${subject.id}` : '/subjects', { method: subject ? 'PATCH' : 'POST', body: { name, code } });
      onSaved(subject ? `Saved ${name}` : `Added ${name}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={subject ? 'Edit subject' : 'Add subject'} onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Subject name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Data Structures" /></Field>
        <Field label="Subject code (optional)"><input className="mono" value={code ?? ''} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={24} placeholder="CS201" /></Field>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}>{subject ? 'Save changes' : 'Add subject'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

function RemoveSubject({ subject, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    try {
      await api(`/subjects/${subject.id}`, { method: 'DELETE' });
      onDone(`Removed ${subject.name}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Sheet title={`Remove ${subject.name}?`} onClose={onClose} busy={busy} center>
      <p>It disappears from the list you choose from when making a quiz.</p>
      <ErrorNote>{error}</ErrorNote>
      <SheetActions onCancel={onClose} busy={busy}>
        <button type="button" className="btn btn-danger clay" onClick={run} disabled={busy}>Remove subject</button>
      </SheetActions>
    </Sheet>
  );
}

export function SubjectsTab({ tabs }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState(null);

  const load = useCallback(() => api('/subjects').then((data) => setItems(data.items)).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const finished = (text) => {
    setSheet(null);
    toast(text);
    load();
  };

  const add = <button type="button" className="btn btn-primary clay" onClick={() => setSheet({ type: 'form' })}><Plus aria-hidden="true" />Add subject</button>;

  return (
    <>
      <PageHeader eyebrow="Quizzes are grouped by subject" title="Subjects" action={add} />
      {tabs}
      <ErrorNote>{error}</ErrorNote>
      {items && !items.length && <EmptyState icon={BookOpen} title="No subjects yet">Add the subjects you set quizzes for.</EmptyState>}
      {items?.length > 0 && (
        <ul className="subjects table-card clay">
          {items.map((subject) => (
            <li key={subject.id}>
              <span className="code mono">{subject.code || '—'}</span>
              <span className="grow">{subject.name}<small>{plural(subject.quizzes, 'quiz', 'quizzes')}</small></span>
              <button type="button" className="icon-btn" onClick={() => setSheet({ type: 'form', subject })} aria-label={`Edit ${subject.name}`}><Pencil /></button>
              <button type="button" className="icon-btn danger" onClick={() => setSheet({ type: 'remove', subject })} aria-label={`Remove ${subject.name}`}><Trash2 /></button>
            </li>
          ))}
        </ul>
      )}
      {sheet?.type === 'form' && <SubjectForm subject={sheet.subject} onClose={() => setSheet(null)} onSaved={finished} />}
      {sheet?.type === 'remove' && <RemoveSubject subject={sheet.subject} onClose={() => setSheet(null)} onDone={finished} />}
    </>
  );
}
