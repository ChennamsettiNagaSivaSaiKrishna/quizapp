import { IdCard, Info, Mail, Phone, User } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';

/** Add (no account) or edit one student or faculty member. */
export function AccountForm({ role, account, sections, onClose, onSaved }) {
  const student = role === 'student';
  const area = student ? 'students' : 'faculty';
  const [form, setForm] = useState({
    regId: account?.regId ?? '', name: account?.name ?? '', year: account?.year ?? '', sectionId: account?.sectionId ?? '',
    email: account?.email ?? '', phone: account?.phone ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key, upper) => (e) => setForm((now) => ({ ...now, [key]: upper ? e.target.value.toUpperCase() : e.target.value }));
  const offered = sections.filter((item) => !form.year || item.year === Number(form.year));
  // A section brings its year with it, and a different year leaves the section behind.
  const setYear = (e) => {
    const value = e.target.value;
    setForm((now) => ({ ...now, year: value, sectionId: sections.some((item) => item.id === Number(now.sectionId) && item.year === Number(value)) ? now.sectionId : '' }));
  };
  const setSection = (e) => {
    const value = e.target.value;
    setForm((now) => ({ ...now, sectionId: value, year: sections.find((item) => item.id === Number(value))?.year ?? now.year }));
  };
  const moving = Boolean(account?.sectionId) && String(form.sectionId) !== String(account.sectionId);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { year, sectionId, ...rest } = form;
    const body = student ? { ...rest, year, sectionId: sectionId ? Number(sectionId) : null } : rest;
    if (account && body.regId === account.regId) delete body.regId;
    try {
      const saved = await api(account ? `/${area}/${account.id}` : `/${area}`, { method: account ? 'PATCH' : 'POST', body });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const title = account ? `Edit ${account.name}` : student ? 'Add student' : 'Add faculty';

  return (
    <Sheet title={title} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={submit} noValidate>
        <Field label={student ? 'Registration ID' : 'Employee ID'} icon={IdCard}>
          <input className="mono" value={form.regId} onChange={set('regId', true)} maxLength={24} autoCapitalize="characters" spellCheck="false" placeholder={student ? '22CS046' : 'EMP021'} />
        </Field>
        <Field label="Full name" icon={User}><input value={form.name} onChange={set('name')} maxLength={120} autoComplete="off" /></Field>
        {student && (
          <Field label="Year (optional)">
            <select value={form.year ?? ''} onChange={setYear}>
              <option value="">Not set</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n}</option>)}
            </select>
          </Field>
        )}
        {student && sections.length > 0 && (
          <Field label="Section (optional)">
            <select value={form.sectionId} onChange={setSection}>
              <option value="">No section</option>
              {offered.map((item) => <option key={item.id} value={item.id}>{form.year ? `Section ${item.name}` : `Year ${item.year} · Section ${item.name}`}</option>)}
            </select>
          </Field>
        )}
        {moving && <p className="alert info"><Info aria-hidden="true" />A team’s members are all from one section, so moving them can take them out of their team.</p>}
        <Field label="Email (optional)" icon={Mail}><input type="email" value={form.email ?? ''} onChange={set('email')} maxLength={190} autoComplete="off" /></Field>
        <Field label="Phone (optional)" icon={Phone}><input type="tel" className="mono" value={form.phone ?? ''} onChange={set('phone')} maxLength={24} autoComplete="off" /></Field>
        {!account && (
          <p className="alert info"><Info aria-hidden="true" />
            {student ? 'They sign in with the default password and must choose their own.' : 'They get full admin rights. They sign in with the default password and must choose their own.'}
          </p>
        )}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}>{busy ? 'Saving…' : account ? 'Save changes' : title}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
