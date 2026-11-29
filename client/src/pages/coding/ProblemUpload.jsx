// Upload problems from a file: choose it, check the rows, add the ticked ones.
// The server says which rows can be added; nothing is added until then.
import { CircleAlert, CircleCheck, Download, FileSpreadsheet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { downloadProblemTemplate, readProblemFile } from '../people/sheetFile.js';

const toApi = ({ row, url, title, description }) => ({ row, url, title, description });

export function ProblemUpload({ onClose, onAdded }) {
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
      const read = await readProblemFile(file);
      setRows(read.map((r) => ({ ...r, pick: true })));
      setFileName(file.name);
    } catch (err) {
      setError(err.message);
    }
  };

  // Checked again whenever the ticks change, as one row can stand in the way of another.
  const pending = useMemo(() => JSON.stringify((rows ?? []).filter((r) => r.pick).map(toApi)), [rows]);
  const settled = useDebounced(pending, 350);

  useEffect(() => {
    const picked = JSON.parse(settled);
    if (!picked.length) {
      setChecked({ ready: [], skipped: [], for: settled });
      return undefined;
    }
    let live = true;
    api('/coding/problems/upload', { method: 'POST', body: { dryRun: true, rows: picked } })
      .then((result) => live && setChecked({ ready: result.ready, skipped: result.skipped, for: settled }))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [settled]);

  const stale = pending !== settled || checked.for !== settled;
  const ready = new Map(checked.ready.map((r) => [r.row, r]));
  const reasons = new Map(checked.skipped.map((r) => [r.row, r.reason]));
  const list = rows ?? [];

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      const good = list.filter((r) => r.pick && ready.has(r.row));
      const result = await api('/coding/problems/upload', { method: 'POST', body: { rows: good.map(toApi) } });
      setAdded(result.created);
      onAdded();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  if (!rows) {
    return (
      <Sheet title="Upload problems" onClose={onClose}>
        <div className="steps"><span className="on">1. Choose file</span><span>2. Check and add</span></div>
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); open(e.dataTransfer.files[0]); }}>
          <FileSpreadsheet aria-hidden="true" />
          <strong>Drop an Excel or CSV file here</strong>
          <span className="eyebrow">Columns: Link, Title, Description</span>
          <button type="button" className="btn btn-soft" onClick={() => input.current.click()}>Choose file</button>
          <input ref={input} id="problem-file" type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { open(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <button type="button" className="btn btn-soft" onClick={() => downloadProblemTemplate().catch(() => setError('The template could not be made'))}><Download aria-hidden="true" />Download the template</button>
        <p className="eyebrow">A row with a link needs nothing else. A row without one is your own problem and needs a title and a description. Up to 200 rows.</p>
        <ErrorNote>{error}</ErrorNote>
      </Sheet>
    );
  }

  if (added !== null) {
    return (
      <Sheet title="Check and add" onClose={onClose}>
        <p className="alert info" role="status"><CircleCheck aria-hidden="true" />Added {plural(added, 'problem')}. Assign them from your list.</p>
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
      <ErrorNote>{error}</ErrorNote>
      <ul className="rows">
        {list.map((r) => {
          const good = r.pick ? ready.get(r.row) : null;
          const reason = r.pick && !stale ? reasons.get(r.row) : '';
          const state = !r.pick ? 'Not selected' : stale ? 'Checking…' : good ? 'Ready' : '';
          const name = good?.title || r.title || r.url || 'No title';
          return (
            <li key={r.row} className={`urow neu cd-up${reason ? ' problem' : ''}${r.pick ? '' : ' off'}`}>
              <div className="urow-head">
                <input type="checkbox" checked={r.pick} onChange={(e) => setRows((now) => now.map((x) => (x.row === r.row ? { ...x, pick: e.target.checked } : x)))} aria-label={`Add row ${r.row}`} />
                <span className="eyebrow">Row {r.row}</span>
                {state && <span className="state">{state}</span>}
              </div>
              <strong>{name}</strong>
              <small>{good ? `${good.site} · ${good.auto ? 'checked automatically' : 'screenshot'}, 15 XP` : r.url || r.description.slice(0, 80)}</small>
              {reason && <p className="why"><CircleAlert aria-hidden="true" />{reason}</p>}
            </li>
          );
        })}
      </ul>
      <p className="ex-note">To correct a row, change it in your file and upload again. Rows already added are not added twice.</p>
      <div className="sheet-foot">
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="button" className="btn btn-primary clay" onClick={add} disabled={busy || stale || !ready.size}>{busy ? 'Working…' : `Add ${plural(ready.size, 'problem')}`}</button>
        </SheetActions>
      </div>
    </Sheet>
  );
}
