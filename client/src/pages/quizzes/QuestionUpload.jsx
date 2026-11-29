// Upload questions: choose a file, tick and correct rows, add them. Added ones can be edited here too.
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { downloadQuestionTemplate, OPTION_KEYS, readQuestionFile } from '../people/sheetFile.js';
import { TYPE_TEXT } from './format.js';

// The spellings a file may use, as the server also accepts them.
const SPELLINGS = {
  mcq: ['mcq', 'multiplechoice'],
  tf: ['tf', 'true/false', 'trueorfalse', 'truefalse'],
  typed: ['typed', 'typedanswer', 'shortanswer', 'fillintheblank'],
};
const typeOf = (text) => Object.keys(SPELLINGS).find((type) => SPELLINGS[type].includes(String(text).toLowerCase().replace(/\s+/g, '')));

const toApi =(r) => ({ row: r.row, type: r.type, question: r.question, answer: r.answer, explanation: r.explanation, options: OPTION_KEYS.map((k) => r[k]) });

export function QuestionUpload({ quiz, onClose, onAdded, onEdit }) {
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [reasons, setReasons] = useState({});
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const input = useRef(null);
  const types = quiz.questionTypes;
  const several = types.length > 1;
  const withOptions = types.includes('mcq');

  const open = async (file) => {
    if (!file) return;
    setError('');
    try {
      const read = await readQuestionFile(file);
      setRows(read.map((r) => ({ ...r, pick: true })));
      setFileName(file.name);
      setChecking(true);
    } catch (err) {
      setError(err.message);
    }
  };

  const pending = useMemo(() => JSON.stringify((rows ?? []).filter((r) => r.pick && !r.id).map(toApi)), [rows]);
  const settled = useDebounced(pending, 350);

  useEffect(() => {
    const picked = JSON.parse(settled);
    if (!picked.length) {
      setReasons({});
      setChecking(false);
      return undefined;
    }
    let live = true;
    setChecking(true);
    api(`/quizzes/${quiz.id}/questions/upload`, { method: 'POST', body: { dryRun: true, rows: picked } })
      .then((result) => live && setReasons(Object.fromEntries(result.skipped.map((s) => [s.row, s.reason]))))
      .catch((err) => live && setError(err.message))
      .finally(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [settled, quiz.id]);

  const edit = (line, field, value) => {
    setDone('');
    setRows((now) => now.map((r) => (r.row === line ? { ...r, [field]: value } : r)));
  };

  const list = rows ?? [];
  const waiting = list.filter((r) => !r.id);
  const added = list.filter((r) => r.id);
  const ready = waiting.filter((r) => r.pick && !reasons[r.row]);
  const problems = waiting.filter((r) => r.pick && reasons[r.row]);
  const stale = checking || pending !== settled;
  const allPicked = waiting.length > 0 && waiting.every((r) => r.pick);

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api(`/quizzes/${quiz.id}/questions/upload`, { method: 'POST', body: { rows: ready.map(toApi) } });
      const ids = new Map(result.added.map((a) => [a.row, a.id]));
      setRows((now) => now.map((r) => (ids.has(r.row) ? { ...r, id: ids.get(r.row), pick: false } : r)));
      setDone(`Added ${plural(result.created, 'question')}.`);
      onAdded();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const close = () => {
    if (waiting.length && !added.length && rows && !window.confirm('Close without adding these questions?')) return;
    onClose();
  };

  if (!rows) {
    return (
      <Sheet title="Upload questions" onClose={onClose}>
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); open(e.dataTransfer.files[0]); }}>
          <FileSpreadsheet aria-hidden="true" />
          <strong>Drop an Excel or CSV file here</strong>
          <span className="eyebrow">Columns: {several ? 'Type, ' : ''}Question, {withOptions ? 'Option A to D, ' : ''}Answer, Explanation</span>
          <button type="button" className="btn btn-soft" onClick={() => input.current.click()}>Choose file</button>
          <input ref={input} id="question-file" type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { open(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <button type="button" className="btn btn-soft" onClick={() => downloadQuestionTemplate(types).catch(() => setError('The template could not be made'))}><Download aria-hidden="true" />Download the template</button>
        <p className="eyebrow">
          {withOptions && 'Multiple choice: Answer is the letter of the correct option. '}
          {types.includes('tf') && 'True / False: Answer is True or False. '}
          {types.includes('typed') && 'Typed: separate accepted answers with | '}
        </p>
        <ErrorNote>{error}</ErrorNote>
      </Sheet>
    );
  }

  const box = (r, field, label, wide, area) => (
    <label className={`cell${wide ? ' full' : ''}`} key={field}>
      <span>{label}</span>
      {area
        ? <textarea aria-label={label} rows="2" value={r[field]} maxLength={2000} onChange={(e) => edit(r.row, field, e.target.value)} />
        : <input value={r[field]} maxLength={field === 'answer' ? 2000 : 500} onChange={(e) => edit(r.row, field, e.target.value)} />}
    </label>
  );

  return (
    <Sheet title="Check and add" onClose={close} wide busy={busy}>
      <div className="counts">
        <div className="count ok clay"><b>{stale ? '…' : ready.length}</b>ready to add</div>
        <div className="count no clay"><b>{stale ? '…' : problems.length}</b>need a fix</div>
        <div className="count clay"><b>{added.length}</b>added</div>
      </div>
      <div className="upload-tools">
        <span className="eyebrow">{fileName} · {plural(list.length, 'row')}</span>
        {waiting.length > 0 && <label className="check"><input type="checkbox" checked={allPicked} onChange={(e) => setRows((now) => now.map((r) => (r.id ? r : { ...r, pick: e.target.checked })))} />Select all to add</label>}
      </div>
      {done && <p className="alert info" role="status"><CircleCheck aria-hidden="true" />{done}</p>}
      <ErrorNote>{error}</ErrorNote>
      <ul className="rows">
        {list.map((r) => {
          if (r.id) {
            return (
              <li key={r.row} className="urow neu">
                <div className="urow-head">
                  <CircleCheck className="made" aria-hidden="true" />
                  <span className="eyebrow">Row {r.row}</span>
                  <span className="state">Added</span>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => onEdit(r.id)}><Pencil aria-hidden="true" />Edit</button>
                </div>
                <p className="added-text">{r.question}</p>
              </li>
            );
          }
          const reason = r.pick ? reasons[r.row] : '';
          const state = !r.pick ? 'Not selected' : stale ? 'Checking…' : reason ? '' : 'Ready';
          return (
            <li key={r.row} className={`urow neu qrow${reason ? ' problem' : ''}${r.pick ? '' : ' off'}`}>
              <div className="urow-head">
                <input type="checkbox" checked={r.pick} onChange={(e) => edit(r.row, 'pick', e.target.checked)} aria-label={`Add row ${r.row}`} />
                <span className="eyebrow">Row {r.row}</span>
                {state && <span className="state">{state}</span>}
                <button type="button" className="icon-btn" onClick={() => setRows((now) => now.filter((x) => x.row !== r.row))} aria-label={`Remove row ${r.row}`}><Trash2 /></button>
              </div>
              <div className="cells">
                {several && (
                  <label className="cell">
                    <span>Type</span>
                    <select value={types.includes(typeOf(r.type)) ? typeOf(r.type) : r.type} onChange={(e) => edit(r.row, 'type', e.target.value)}>
                      {!types.includes(typeOf(r.type)) && <option value={r.type}>{r.type || 'Choose'}</option>}
                      {types.map((t) => <option key={t} value={t}>{TYPE_TEXT[t]}</option>)}
                    </select>
                  </label>
                )}
                {box(r, 'answer', 'Answer')}
                {box(r, 'question', 'Question', true, true)}
                {withOptions && OPTION_KEYS.filter((k, i) => i < 4 || r[k]).map((k) => box(r, k, `Option ${k.toUpperCase()}`))}
                {box(r, 'explanation', 'Explanation', true)}
              </div>
              {reason && <p className="why"><CircleAlert aria-hidden="true" />{reason}</p>}
            </li>
          );
        })}
      </ul>
      <div className="sheet-foot">
        <SheetActions onCancel={close} busy={busy}>
          {waiting.length > 0
            ? <button type="button" className="btn btn-primary clay" onClick={add} disabled={busy || stale || !ready.length}>{busy ? 'Working…' : `Add ${plural(ready.length, 'question')}`}</button>
            : <button type="button" className="btn btn-primary clay" onClick={onClose}>Finish</button>}
        </SheetActions>
      </div>
    </Sheet>
  );
}
