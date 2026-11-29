// Upload a class list in three steps: choose the file, pick and correct rows, then create.
// Created students stay in the same table and can still be corrected and saved.
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, Info, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { COLUMNS, downloadTemplate, readClassList } from './sheetFile.js';

const LABELS = { regId: 'ID', name: 'Name', year: 'Year', section: 'Section', email: 'Email', phone: 'Phone' };
const MAX_LENGTH = { regId: 24, name: 120, year: 1, section: 20, email: 190, phone: 24 };
const SHOWN = 100;

const body = (rows, dryRun) => ({ dryRun, rows: rows.map((r) => Object.fromEntries([['row', r.row], ...COLUMNS.map((c) => [c, r[c]])])) });
const changed = (row) => row.saved && COLUMNS.some((c) => String(row[c]) !== String(row.saved[c] ?? ''));

export function UploadSheet({ onClose }) {
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [reasons, setReasons] = useState({}); // row number -> why it cannot be created
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [limit, setLimit] = useState(SHOWN);
  const [done, setDone] = useState('');
  const input = useRef(null);

  const open = async (file) => {
    if (!file) return;
    setError('');
    try {
      const read = await readClassList(file);
      setRows(read.map((r) => ({ ...r, pick: true })));
      setFileName(file.name);
      setChecking(true);
    } catch (err) {
      setError(err.message);
    }
  };

  // The rows still waiting to be created, as one string so the check runs only when they change.
  const pending = useMemo(() => JSON.stringify((rows ?? []).filter((r) => r.pick && !r.id).map((r) => [r.row, ...COLUMNS.map((c) => r[c])])), [rows]);
  const settled = useDebounced(pending, 350);

  useEffect(() => {
    const picked = JSON.parse(settled).map(([row, ...values]) => ({ row, ...Object.fromEntries(COLUMNS.map((c, i) => [c, values[i]])) }));
    if (!picked.length) {
      setReasons({});
      setChecking(false);
      return undefined;
    }
    let live = true;
    setChecking(true);
    api('/students/upload', { method: 'POST', body: body(picked, true) })
      .then((result) => live && setReasons(Object.fromEntries(result.skipped.map((s) => [s.row, s.reason]))))
      .catch((err) => live && setError(err.message))
      .finally(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [settled]);

  const edit = (line, column, value) => {
    setDone('');
    setRows((now) => now.map((r) => (r.row === line ? { ...r, [column]: column === 'regId' ? value.toUpperCase() : value, saveError: '' } : r)));
  };
  const pick = (line, value) => setRows((now) => now.map((r) => (r.row === line ? { ...r, pick: value } : r)));
  const remove = (line) => setRows((now) => now.filter((r) => r.row !== line));

  const list = rows ?? [];
  const waiting = list.filter((r) => !r.id);
  const created = list.filter((r) => r.id);
  const ready = waiting.filter((r) => r.pick && !reasons[r.row]);
  const problems = waiting.filter((r) => r.pick && reasons[r.row]);
  const dirty = created.filter(changed);
  const stale = checking || pending !== settled;
  const visible = onlyProblems ? problems : list;
  const allPicked = waiting.length > 0 && waiting.every((r) => r.pick);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api('/students/upload', { method: 'POST', body: body(ready, false) });
      const made = new Map(result.accounts.map((a) => [a.row, a]));
      setRows((now) => now.map((r) => {
        const account = made.get(r.row);
        if (!account) return r;
        const saved = Object.fromEntries(COLUMNS.map((c) => [c, String(account[c] ?? '')]));
        return { ...r, ...saved, id: account.id, saved, pick: false };
      }));
      setReasons((now) => ({ ...now, ...Object.fromEntries(result.skipped.map((s) => [s.row, s.reason])) }));
      setDone(`Created ${plural(result.created, 'student')}. You can still correct them below.`);
      setOnlyProblems(false);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  // Saves corrections to students already created, one at a time.
  const saveChanges = async () => {
    setBusy(true);
    setError('');
    let saved = 0;
    for (const row of dirty) {
      try {
        const patch = Object.fromEntries(COLUMNS.map((c) => [c, row[c]]));
        if (patch.regId === row.saved.regId) delete patch.regId;
        const account = await api(`/students/${row.id}`, { method: 'PATCH', body: patch });
        const clean = Object.fromEntries(COLUMNS.map((c) => [c, String(account[c] ?? '')]));
        setRows((now) => now.map((r) => (r.row === row.row ? { ...r, ...clean, saved: clean, saveError: '' } : r)));
        saved += 1;
      } catch (err) {
        setRows((now) => now.map((r) => (r.row === row.row ? { ...r, saveError: err.message } : r)));
      }
    }
    setDone(saved === dirty.length ? `Saved ${plural(saved, 'change')}.` : `Saved ${saved} of ${dirty.length}. See the rows marked below.`);
    setBusy(false);
  };

  const close = () => {
    const unsaved = dirty.length > 0 || (waiting.length > 0 && created.length === 0 && rows);
    if (unsaved && !window.confirm('Close without saving? Rows that are not created or saved will be lost.')) return;
    onClose();
  };

  if (!rows) {
    return (
      <Sheet title="Upload a class list" onClose={onClose}>
        <div className="steps"><span className="on">1. Choose file</span><span>2. Check and create</span></div>
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); open(e.dataTransfer.files[0]); }}>
          <FileSpreadsheet aria-hidden="true" />
          <strong>Drop an Excel or CSV file here</strong>
          <span className="eyebrow">Columns: ID, name, year, section, email, phone</span>
          <button type="button" className="btn btn-soft" onClick={() => input.current.click()}>Choose file</button>
          <input ref={input} id="class-file" type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { open(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <button type="button" className="btn btn-soft" onClick={() => downloadTemplate().catch(() => setError('The template could not be made'))}><Download aria-hidden="true" />Download the template</button>
        <p className="eyebrow">Up to 2,000 rows. Only ID and name are required. Nothing is created until you check the rows and press Create.</p>
        <ErrorNote>{error}</ErrorNote>
      </Sheet>
    );
  }

  return (
    <Sheet title="Check and create" onClose={close} wide busy={busy}>
      <div className="steps"><span className="on">1. Choose file</span><span className="on">2. Check and create</span></div>
      <div className="counts">
        <div className="count ok clay"><b>{stale ? '…' : ready.length}</b>ready to create</div>
        <div className="count no clay"><b>{stale ? '…' : problems.length}</b>need a fix</div>
        <div className="count clay"><b>{created.length}</b>created</div>
      </div>
      <div className="upload-tools">
        <span className="eyebrow">{fileName} · {plural(list.length, 'row')}</span>
        {waiting.length > 0 && (
          <label className="check"><input type="checkbox" checked={allPicked} onChange={(e) => setRows((now) => now.map((r) => (r.id ? r : { ...r, pick: e.target.checked })))} />Select all to create</label>
        )}
        {(problems.length > 0 || onlyProblems) && (
          <label className="check"><input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />Show only rows that need a fix</label>
        )}
      </div>
      {done && <p className="alert info" role="status"><CircleCheck aria-hidden="true" />{done}</p>}
      <ErrorNote>{error}</ErrorNote>

      <ul className="rows">
        {visible.slice(0, limit).map((r) => {
          const reason = r.saveError || (!r.id && r.pick ? reasons[r.row] : '');
          const state = r.id ? (changed(r) ? 'Not saved yet' : 'Created') : !r.pick ? 'Not selected' : stale ? 'Checking…' : reason ? '' : 'Ready';
          return (
            <li key={r.row} className={`urow neu${reason ? ' problem' : ''}${!r.id && !r.pick ? ' off' : ''}`}>
              <div className="urow-head">
                {r.id ? <CircleCheck className="made" aria-hidden="true" />
                  : <input type="checkbox" checked={r.pick} onChange={(e) => pick(r.row, e.target.checked)} aria-label={`Create row ${r.row}`} />}
                <span className="eyebrow">Row {r.row}</span>
                {state && <span className="state">{state}</span>}
                {!r.id && <button type="button" className="icon-btn" onClick={() => remove(r.row)} aria-label={`Remove row ${r.row}`}><Trash2 /></button>}
              </div>
              <div className="cells">
                {COLUMNS.map((column) => (
                  <label key={column} className={`cell ${column}`}>
                    <span>{LABELS[column]}</span>
                    <input value={r[column]} maxLength={MAX_LENGTH[column]} onChange={(e) => edit(r.row, column, e.target.value)}
                      className={column === 'regId' || column === 'phone' ? 'mono' : ''} inputMode={column === 'year' ? 'numeric' : undefined} spellCheck="false" />
                  </label>
                ))}
              </div>
              {reason && <p className="why"><CircleAlert aria-hidden="true" />{reason}</p>}
            </li>
          );
        })}
      </ul>
      {visible.length > limit && <button type="button" className="btn btn-soft" onClick={() => setLimit(limit + SHOWN)}>Show {Math.min(SHOWN, visible.length - limit)} more rows</button>}
      {!visible.length && <p className="eyebrow">No rows to show.</p>}

      {waiting.length > 0 && <p className="alert info"><Info aria-hidden="true" />New students sign in with the default password and must choose their own.</p>}
      <div className="sheet-foot">
        <SheetActions onCancel={close} busy={busy}>
          {dirty.length > 0 && <button type="button" className="btn btn-primary clay" onClick={saveChanges} disabled={busy}>Save {plural(dirty.length, 'change')}</button>}
          {waiting.length > 0
            ? <button type="button" className={`btn clay ${dirty.length ? '' : 'btn-primary'}`} onClick={create} disabled={busy || stale || !ready.length}>{busy ? 'Working…' : `Create ${plural(ready.length, 'student')}`}</button>
            : !dirty.length && <button type="button" className="btn btn-primary clay" onClick={onClose}>Finish</button>}
        </SheetActions>
      </div>
    </Sheet>
  );
}
