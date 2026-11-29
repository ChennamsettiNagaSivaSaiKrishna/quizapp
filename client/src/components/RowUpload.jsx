// Many items from a file: choose it, check the rows, add the ticked ones. The server says which rows
// can be added and why the others cannot; nothing is added until then.
import { CircleAlert, CircleCheck, Download, FileSpreadsheet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { Sheet, SheetActions } from './Sheet.jsx';
import { ErrorNote, plural, useDebounced } from './ui.jsx';

/**
 * `read(file)` gives rows with a `row` number; `send` is what the server gets for one of them; `url` takes
 * { rows, dryRun, ...extra } and answers { created, ready, skipped }. `describe(row, ready)` names a row.
 * `controls` are choices that go with the whole file, shown before and during the check.
 */
export function RowUpload({ title, noun, columns, help, footnote, added: addedText, inputId, read, template, url, extra, controls = null, send, describe, onClose, onAdded }) {
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [checked, setChecked] = useState({ ready: [], skipped: [], for: '' });
  const [added, setAdded] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);

  const open = async (file) => {
    if (!file) return;
    setError('');
    try {
      const found = await read(file);
      setRows(found.map((r) => ({ ...r, pick: true })));
      setFileName(file.name);
    } catch (err) {
      setError(err.message);
    }
  };

  // Checked again whenever the ticks change, as one row can stand in the way of another.
  const pending = useMemo(() => JSON.stringify((rows ?? []).filter((r) => r.pick).map(send)), [rows, send]);
  const settled = useDebounced(pending, 350);
  const extraText = JSON.stringify(extra ?? {});

  useEffect(() => {
    const picked = JSON.parse(settled);
    if (!picked.length) {
      setChecked({ ready: [], skipped: [], for: settled });
      return undefined;
    }
    let live = true;
    api(url, { method: 'POST', body: { ...JSON.parse(extraText), dryRun: true, rows: picked } })
      .then((result) => live && setChecked({ ready: result.ready, skipped: result.skipped, for: settled }))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [settled, url, extraText]);

  const stale = pending !== settled || checked.for !== settled;
  const ready = new Map(checked.ready.map((r) => [r.row, r]));
  const reasons = new Map(checked.skipped.map((r) => [r.row, r.reason]));
  const list = rows ?? [];

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      const good = list.filter((r) => r.pick && ready.has(r.row));
      const result = await api(url, { method: 'POST', body: { ...(extra ?? {}), rows: good.map(send) } });
      setAdded(result.created);
      onAdded();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  if (!rows) {
    return (
      <Sheet title={title} onClose={onClose}>
        <div className="steps"><span className="on">1. Choose file</span><span>2. Check and add</span></div>
        {controls}
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); open(e.dataTransfer.files[0]); }}>
          <FileSpreadsheet aria-hidden="true" />
          <strong>Drop an Excel or CSV file here</strong>
          <span className="eyebrow">Columns: {columns}</span>
          <button type="button" className="btn btn-soft" onClick={() => input.current.click()}>Choose file</button>
          <input ref={input} id={inputId} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { open(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <button type="button" className="btn btn-soft" onClick={() => template().catch(() => setError('The template could not be made'))}><Download aria-hidden="true" />Download the template</button>
        <p className="eyebrow">{help}</p>
        <ErrorNote>{error}</ErrorNote>
      </Sheet>
    );
  }

  if (added !== null) {
    return (
      <Sheet title="Check and add" onClose={onClose}>
        <p className="alert info" role="status"><CircleCheck aria-hidden="true" />Added {plural(added, noun)}. {addedText}</p>
        <button type="button" className="btn btn-primary clay" onClick={onClose}>Finish</button>
      </Sheet>
    );
  }

  const problems = list.filter((r) => r.pick && reasons.has(r.row)).length;
  return (
    <Sheet title="Check and add" onClose={onClose} busy={busy}>
      <div className="steps"><span className="on">1. Choose file</span><span className="on">2. Check and add</span></div>
      <div className="counts">
        <div className="count ok clay"><b>{stale ? '…' : ready.size}</b>ready to add</div>
        <div className="count no clay"><b>{stale ? '…' : problems}</b>need a fix</div>
        <div className="count clay"><b>{list.length}</b>in the file</div>
      </div>
      <span className="eyebrow">{fileName} · {plural(list.length, 'row')}</span>
      {controls}
      <ErrorNote>{error}</ErrorNote>
      <ul className="rows">
        {list.map((r) => {
          const good = r.pick ? ready.get(r.row) : null;
          const reason = r.pick && !stale ? reasons.get(r.row) : '';
          const state = !r.pick ? 'Not selected' : stale ? 'Checking…' : good ? 'Ready' : '';
          const { name, detail } = describe(r, good);
          return (
            <li key={r.row} className={`urow neu up-row${reason ? ' problem' : ''}${r.pick ? '' : ' off'}`}>
              <div className="urow-head">
                <input type="checkbox" checked={r.pick} onChange={(e) => setRows((now) => now.map((x) => (x.row === r.row ? { ...x, pick: e.target.checked } : x)))} aria-label={`Add row ${r.row}`} />
                <span className="eyebrow">Row {r.row}</span>
                {state && <span className="state">{state}</span>}
              </div>
              <strong>{name}</strong>
              <small>{detail}</small>
              {reason && <p className="why"><CircleAlert aria-hidden="true" />{reason}</p>}
            </li>
          );
        })}
      </ul>
      <p className="ex-note">{footnote}</p>
      <div className="sheet-foot">
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="button" className="btn btn-primary clay" onClick={add} disabled={busy || stale || !ready.size}>{busy ? 'Working…' : `Add ${plural(ready.size, noun)}`}</button>
        </SheetActions>
      </div>
    </Sheet>
  );
}
