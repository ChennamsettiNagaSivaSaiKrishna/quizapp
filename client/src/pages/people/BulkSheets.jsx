// Nothing risky happens without saying who it touches first.
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { sectionLabel } from '../classes/sections.js';

export const DONE = { delete: 'Deleted', restore: 'Restored', purge: 'Erased', reset: 'Reset the password of', deactivate: 'Deactivated', activate: 'Activated' };

const ACTIONS = {
  delete: { api: 'delete', title: (n) => `Delete ${n}?`, note: 'They are signed out and cannot sign in. You can restore them from the Deleted filter.', button: (n) => `Delete ${n}`, danger: true },
  restore: { api: 'restore', title: (n) => `Restore ${n}?`, note: 'They can sign in again with the password they had.', button: (n) => `Restore ${n}` },
  purge: { api: 'purge', title: (n) => `Erase ${n} forever?`, note: 'This cannot be undone.', button: () => 'Erase forever', danger: true },
  reset: { api: 'reset', title: (n) => `Reset password for ${n}?`, note: 'They are signed out. They sign in with the default password and must choose a new one.', button: () => 'Reset password' },
  deactivate: { api: 'update', changes: { active: false }, title: (n) => `Deactivate ${n}?`, note: 'They are signed out and cannot sign in until you activate them again.', button: (n) => `Deactivate ${n}`, danger: true },
  activate: { api: 'update', changes: { active: true }, title: (n) => `Activate ${n}?`, note: 'They can sign in again.', button: (n) => `Activate ${n}` },
};

function usePreview(area, action, ids) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/${area}/bulk/preview`, { method: 'POST', body: { action, ids } }).then(setPreview).catch((err) => setError(err.message));
  }, [area, action, ids]);
  return { preview, error, setError };
}

function Names({ preview }) {
  return (
    <>
      <ul className="names neu-in">
        {preview.sample.map((row) => <li key={row.regId}><span className="mono">{row.regId}</span><span>{row.name}</span></li>)}
      </ul>
      {preview.count > preview.sample.length && <p className="eyebrow">and {preview.count - preview.sample.length} more</p>}
      {preview.ignored > 0 && <p className="eyebrow">{preview.ignored} selected {preview.ignored === 1 ? 'account is' : 'accounts are'} left as is.</p>}
    </>
  );
}

export function ConfirmAction({ area, one, action, ids, onClose, onDone }) {
  const spec = ACTIONS[action];
  const [fixedIds] = useState(ids);
  const { preview, error, setError } = usePreview(area, spec.api, fixedIds);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const label = plural(preview?.count ?? fixedIds.length, one);

  const run = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api(`/${area}/bulk`, { method: 'POST', body: { action: spec.api, ids: fixedIds, changes: spec.changes, ...(action === 'purge' && { confirm: typed }) } });
      onDone(result.done);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const blocked = busy || !preview?.count || (action === 'purge' && typed !== 'DELETE');

  return (
    <Sheet title={spec.title(label)} onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={run}>
        <p>{spec.note}</p>
        {action === 'purge' && preview && <p><strong>This also erases {plural(preview.attempts ?? 0, 'quiz attempt')} and {plural(preview.badges ?? 0, 'badge')}.</strong></p>}
        {preview && <Names preview={preview} />}
        {action === 'purge' && (
          <Field label="Type DELETE to confirm"><input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck="false" placeholder="DELETE" /></Field>
        )}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className={`btn clay ${spec.danger ? 'btn-danger' : 'btn-primary'}`} disabled={blocked}>{busy ? 'Working…' : spec.button(label)}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

export function BulkEdit({ area, ids, one, sections = [], onClose, onDone }) {
  const [fixedIds] = useState(ids);
  const { preview, error, setError } = usePreview(area, 'update', fixedIds);
  const [year, setYear] = useState('keep');
  const [section, setSection] = useState('keep');
  const [active, setActive] = useState('keep');
  const [leaving, setLeaving] = useState(0);
  const [busy, setBusy] = useState(false);
  const label = plural(preview?.count ?? fixedIds.length, one);
  const changes = {
    // A chosen section sets the year itself.
    ...(year !== 'keep' && !Number(section) && { year: year === 'none' ? null : Number(year) }),
    ...(section !== 'keep' && { sectionId: section === 'none' ? null : Number(section) }),
    ...(active !== 'keep' && { active: active === 'on' }),
  };

  // Moving people can take them out of their teams: say how many before it happens.
  const moves = JSON.stringify(Object.fromEntries(Object.entries(changes).filter(([key]) => key !== 'active')));
  useEffect(() => {
    if (moves === '{}') {
      setLeaving(0);
      return undefined;
    }
    let live = true;
    api(`/${area}/bulk/preview`, { method: 'POST', body: { action: 'update', ids: fixedIds, changes: JSON.parse(moves) } })
      .then((result) => live && setLeaving(result.leaving ?? 0))
      .catch(() => live && setLeaving(0));
    return () => {
      live = false;
    };
  }, [area, fixedIds, moves]);

  const run = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api(`/${area}/bulk`, { method: 'POST', body: { action: 'update', ids: fixedIds, changes } });
      onDone(result);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={`Edit ${label}`} onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={run}>
        <p className="eyebrow">Only the fields you change are updated.</p>
        <div className="two">
          <Field label="Year">
            <select value={Number(section) ? 'keep' : year} onChange={(e) => setYear(e.target.value)} disabled={Boolean(Number(section))}>
              <option value="keep">Keep as is</option>
              <option value="none">Not set</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n}</option>)}
            </select>
          </Field>
          {sections.length > 0 && (
            <Field label="Section">
              <select value={section} onChange={(e) => setSection(e.target.value)}>
                <option value="keep">Keep as is</option>
                <option value="none">No section</option>
                {sections.map((item) => <option key={item.id} value={item.id}>{sectionLabel(item)}</option>)}
              </select>
            </Field>
          )}
          <Field label="Status">
            <select value={active} onChange={(e) => setActive(e.target.value)}>
              <option value="keep">Keep as is</option>
              <option value="on">Active</option>
              <option value="off">Deactivated</option>
            </select>
          </Field>
        </div>
        {preview && <Names preview={preview} />}
        {leaving > 0 && <p className="alert info" role="status">{plural(leaving, 'student')} will leave their team.</p>}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy || !preview?.count || !Object.keys(changes).length}>{busy ? 'Saving…' : `Update ${label}`}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
