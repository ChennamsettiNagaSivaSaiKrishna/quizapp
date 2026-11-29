// Teams from a sheet: choose the file, pick and correct rows, then create. Nothing is made until Create.
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { downloadTeamTemplate, readTeamFile } from '../people/sheetFile.js';

const COLUMNS = ['team', 'project', 'regId', 'lead'];
const LABELS = { team: 'Team', project: 'Project', regId: 'Roll no', lead: 'Lead' };
const MAX_LENGTH = { team: 80, project: 200, regId: 24, lead: 8 };

export function TeamUpload({ onClose, onDone }) {
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [checked, setChecked] = useState({ teams: 0, reasons: {} });
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);

  const open = async (file) => {
    if (!file) return;
    setError('');
    try {
      const read = await readTeamFile(file);
      setRows(read.map((r) => ({ ...r, pick: true })));
      setFileName(file.name);
      setChecking(true);
    } catch (err) {
      setError(err.message);
    }
  };

  // The picked rows as one string, so the check runs only when they change.
  const pending = useMemo(() => JSON.stringify((rows ?? []).filter((r) => r.pick).map((r) => [r.row, ...COLUMNS.map((c) => r[c])])), [rows]);
  const settled = useDebounced(pending, 350);
  const asRows = (text) => JSON.parse(text).map(([row, ...values]) => ({ row, ...Object.fromEntries(COLUMNS.map((c, i) => [c, values[i]])) }));

  useEffect(() => {
    const picked = asRows(settled);
    if (!picked.length) {
      setChecked({ teams: 0, reasons: {} });
      setChecking(false);
      return undefined;
    }
    let live = true;
    setChecking(true);
    api('/teams/upload', { method: 'POST', body: { dryRun: true, rows: picked } })
      .then((result) => live && setChecked({ teams: result.teams, reasons: Object.fromEntries(result.skipped.map((s) => [s.row, s.reason])) }))
      .catch((err) => live && setError(err.message))
      .finally(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [settled]);

  const edit = (line, column, value) => setRows((now) => now.map((r) => (r.row === line ? { ...r, [column]: column === 'regId' ? value.toUpperCase() : value } : r)));
  const list = rows ?? [];
  const picked = list.filter((r) => r.pick);
  const problems = picked.filter((r) => checked.reasons[r.row]);
  const stale = checking || pending !== settled;

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api('/teams/upload', { method: 'POST', body: { dryRun: false, rows: asRows(pending) } });
      const left = result.skipped.length;
      onDone(`Created ${plural(result.teams, 'team')}${left ? `. ${plural(left, 'row')} left out` : ''}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (!rows) {
    return (
      <Sheet title="Upload teams" onClose={onClose}>
        <div className="steps"><span className="on">1. Choose file</span><span>2. Check and create</span></div>
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); open(e.dataTransfer.files[0]); }}>
          <FileSpreadsheet aria-hidden="true" />
          <strong>Drop an Excel or CSV file here</strong>
          <span className="eyebrow">One row per member: team, project, roll no, lead (yes or empty)</span>
          <button type="button" className="btn btn-soft" onClick={() => input.current.click()}>Choose file</button>
          <input ref={input} id="team-file" type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { open(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <button type="button" className="btn btn-soft" onClick={() => downloadTeamTemplate().catch(() => setError('The template could not be made'))}><Download aria-hidden="true" />Download the template</button>
        <p className="eyebrow">Students must already be in the class list, and all members of a team in the same section. Nothing is created until you check the rows and press Create.</p>
        <ErrorNote>{error}</ErrorNote>
      </Sheet>
    );
  }

  const close = () => {
    if (window.confirm('Close without creating these teams?')) onClose();
  };

  return (
    <Sheet title="Check and create" onClose={close} wide busy={busy}>
      <div className="steps"><span className="on">1. Choose file</span><span className="on">2. Check and create</span></div>
      <div className="counts">
        <div className="count ok clay"><b>{stale ? '…' : checked.teams}</b>{checked.teams === 1 ? 'team ready' : 'teams ready'}</div>
        <div className="count clay"><b>{stale ? '…' : picked.length - problems.length}</b>rows ready</div>
        <div className="count no clay"><b>{stale ? '…' : problems.length}</b>need a fix</div>
      </div>
      <div className="upload-tools"><span className="eyebrow">{fileName} · {plural(list.length, 'row')}</span></div>
      <ErrorNote>{error}</ErrorNote>
      <ul className="rows">
        {list.map((r) => {
          const reason = r.pick && !stale ? checked.reasons[r.row] : '';
          return (
            <li key={r.row} className={`urow qrow neu${reason ? ' problem' : ''}${r.pick ? '' : ' off'}`}>
              <div className="urow-head">
                <input type="checkbox" checked={r.pick} onChange={(e) => setRows((now) => now.map((x) => (x.row === r.row ? { ...x, pick: e.target.checked } : x)))} aria-label={`Use row ${r.row}`} />
                <span className="eyebrow">Row {r.row}</span>
                <span className="state">{!r.pick ? 'Not selected' : stale ? 'Checking…' : reason ? '' : 'Ready'}</span>
                <button type="button" className="icon-btn" onClick={() => setRows((now) => now.filter((x) => x.row !== r.row))} aria-label={`Remove row ${r.row}`}><Trash2 /></button>
              </div>
              <div className="cells">
                {COLUMNS.map((column) => (
                  <label key={column} className="cell">
                    <span>{LABELS[column]}</span>
                    <input value={r[column]} maxLength={MAX_LENGTH[column]} onChange={(e) => edit(r.row, column, e.target.value)} className={column === 'regId' ? 'mono' : ''} spellCheck="false" />
                  </label>
                ))}
              </div>
              {reason && <p className="why"><CircleAlert aria-hidden="true" />{reason}</p>}
            </li>
          );
        })}
      </ul>
      {!stale && checked.teams > 0 && <p className="alert info" role="status"><CircleCheck aria-hidden="true" />Only the rows marked Ready are used.</p>}
      <div className="sheet-foot">
        <SheetActions onCancel={close} busy={busy}>
          <button type="button" className="btn btn-primary clay" onClick={create} disabled={busy || stale || !checked.teams}>{busy ? 'Working…' : `Create ${plural(checked.teams, 'team')}`}</button>
        </SheetActions>
      </div>
    </Sheet>
  );
}
