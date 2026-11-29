// Faculty: download everything in the app as one file, and put such a file back.
// The server checks the whole file before anything changes; before replacing, this page first
// saves a copy of what is in the app now.
import { Archive, Download, RotateCcw, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { API, api } from '../api/client.js';
import { PageHeader } from '../components/Page.jsx';
import { ErrorNote, Field, useToast } from '../components/ui.jsx';
import { save } from '../lib/download.js';
import { when } from './quizzes/format.js';

// Counts shown side by side on one line.
const LINES = [
  ['Students and faculty', 'students', 'faculty'],
  ['Sections and teams', 'sections', 'teams'],
  ['Team tasks', 'tasks'],
  ['Quizzes and results', 'quizzes', 'attempts'],
  ['Coding problems and solves', 'problems', 'solves'],
];

const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`);

/** "133 · 1" for one column of one line. */
function pick(counts, keys, column) {
  return keys.map((key) => counts.find((item) => item.key === key)?.[column] ?? 0).join(' · ');
}

/** The whole backup as it arrives, with the name the server gave it. */
async function fetchBackup(photos) {
  let res;
  let blob;
  try {
    res = await fetch(`${API}/backup/download${photos ? '?photos=1' : ''}`, { credentials: 'same-origin' });
    if (res.ok) blob = await res.blob();
  } catch {
    throw new Error('The download stopped before it finished. Check your connection and try again.');
  }
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('quiz:signed-out'));
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || 'The backup could not be made. Try again.');
  }
  return { blob, name: /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'quiz-backup.zip' };
}

function DownloadPanel({ summary, onDone }) {
  const toast = useToast();
  const [photos, setPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const file = await fetchBackup(photos);
      save(file.blob, file.name);
      toast(`Saved ${file.name} (${size(file.blob.size)})`);
      onDone();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <section className="panel clay bk" aria-labelledby="bk-down">
      <h2 id="bk-down">Download everything</h2>
      <p className="ex-note">One .zip file with all the app’s data: accounts and passwords, years and sections, teams with members, tasks, progress, topics, links, updates and comments, quizzes with questions, attempts and marks, coding problems, solves and screenshots, points, badges, streaks, settings and uploaded files.</p>
      <table className="bk-table">
        <thead><tr><th scope="col">Now in the app</th><th scope="col"><span className="sr-only">How many</span></th></tr></thead>
        <tbody>
          {LINES.map(([label, ...keys]) => <tr key={label}><th scope="row">{label}</th><td>{pick(summary.counts, keys, 'now')}</td></tr>)}
          <tr><th scope="row">Uploaded files</th><td>{summary.files}{summary.files ? ` (${size(summary.fileBytes)})` : ''}</td></tr>
        </tbody>
      </table>
      <label className="check"><input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} />Include proctoring photos{summary.photoBytes ? ` (${size(summary.photoBytes)} more)` : ''}</label>
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn btn-primary clay self-start" onClick={download} disabled={busy}><Download aria-hidden="true" />{busy ? 'Preparing…' : 'Download backup'}</button>
      <p className="st-warn">The file holds students’ details and their coded passwords. Keep it somewhere private, and download again after every important exam.</p>
    </section>
  );
}

function Steps({ at }) {
  return (
    <div className="steps">
      {['1. Choose the backup', '2. Check', '3. Restore'].map((label, i) => <span key={label} className={i === at ? 'on' : ''} aria-current={i === at ? 'step' : undefined}>{label}</span>)}
    </div>
  );
}

function UploadPanel({ onBusy }) {
  const [checked, setChecked] = useState(null); // what the server found in the chosen file
  const [fileName, setFileName] = useState('');
  const [word, setWord] = useState('');
  const [working, setWorking] = useState(''); // what is happening now, in words
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const input = useRef(null);

  useEffect(() => {
    onBusy(Boolean(working));
    if (!working) return undefined;
    // Closing the page half way would leave the person not knowing how it ended.
    const hold = (event) => event.preventDefault();
    window.addEventListener('beforeunload', hold);
    return () => window.removeEventListener('beforeunload', hold);
  }, [working, onBusy]);

  const choose = async (file) => {
    if (!file || working) return;
    setError('');
    setWorking('Uploading and checking every part…');
    try {
      setChecked(await api('/backup/check', { method: 'POST', body: file }));
      setFileName(file.name);
      setWord('');
    } catch (err) {
      setError(err.message);
    }
    setWorking('');
  };

  const cancel = () => {
    api('/backup/check', { method: 'DELETE' }).catch(() => {});
    setChecked(null);
    setError('');
  };

  const restore = async () => {
    setError('');
    let copy;
    try {
      setWorking('Saving a copy of the app as it is now…');
      const file = await fetchBackup(true);
      copy = file.name.replace('quiz-backup-', 'quiz-backup-before-restore-');
      save(file.blob, copy);
    } catch (err) {
      setError(`Nothing was changed. The copy could not be saved: ${err.message}`);
      setWorking('');
      return;
    }
    try {
      setWorking('Restoring and comparing every row…');
      setResult({ ...(await api('/backup/restore', { method: 'POST', body: { id: checked.id, confirm: word } })), copy, madeAt: checked.madeAt });
    } catch (err) {
      setError(err.message);
      setChecked(null);
    }
    setWorking('');
  };

  if (result) {
    const matched = result.counts.every((item) => item.found === item.expected) && result.files.found === result.files.expected && !result.problems.length;
    const mark = (expected, found) => <td className={expected === found ? 'ok' : 'no'}>{found} {expected === found ? '✓' : '✗'}</td>;
    return (
      <section className="panel clay bk" aria-labelledby="bk-done">
        <Steps at={2} />
        <h2 id="bk-done">{matched ? 'Restored' : 'Restored, but check these'}</h2>
        <p className="ex-note">All {result.rowsChecked.toLocaleString('en-IN')} rows were compared with the backup before they were kept. Counts and files were checked again afterwards.</p>
        <table className="bk-table">
          <thead><tr><th scope="col"><span className="sr-only">What</span></th><th scope="col">Expected</th><th scope="col">Found</th></tr></thead>
          <tbody>
            {LINES.map(([label, ...keys]) => (
              <tr key={label}><th scope="row">{label}</th><td>{pick(result.counts, keys, 'expected')}</td>{mark(pick(result.counts, keys, 'expected'), pick(result.counts, keys, 'found'))}</tr>
            ))}
            <tr><th scope="row">Uploaded files</th><td>{result.files.expected}</td>{mark(result.files.expected, result.files.found)}</tr>
          </tbody>
        </table>
        {result.problems.map((problem) => <ErrorNote key={problem}>{problem}</ErrorNote>)}
        {result.photosKept && <p className="ex-note">The backup had no proctoring photos, so the photos on the server were left as they were.</p>}
        <p className="ex-note">Everyone was signed out. People sign in with the password they had when the backup was made. The copy of the app from before is in your downloads: <b className="bk-name">{result.copy}</b></p>
        <button type="button" className="btn btn-primary clay self-start" onClick={() => window.location.assign(`${import.meta.env.BASE_URL}sign-in`)}>Sign in again</button>
      </section>
    );
  }

  if (!checked) {
    return (
      <section className="panel clay bk" aria-label="Upload a backup">
        <Steps at={0} />
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
          <Archive aria-hidden="true" />
          <strong>Drop the backup .zip here</strong>
          <span className="eyebrow">Only a file downloaded from this Backup page</span>
          <button type="button" className="btn btn-soft" onClick={() => input.current.click()} disabled={Boolean(working)}><Upload aria-hidden="true" />Choose file</button>
          <input ref={input} id="backup-file" type="file" accept=".zip" hidden onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }} />
        </div>
        {working && <p className="ex-note" role="status">{working}</p>}
        <ErrorNote>{error}</ErrorNote>
        <p className="ex-note">Nothing changes until you have seen what the file holds and confirmed.</p>
      </section>
    );
  }

  return (
    <section className="panel clay bk" aria-label="Check the backup">
      <Steps at={1} />
      <p className="bk-file"><strong className="bk-name">{fileName}</strong><span className="ex-note">Made {when(checked.madeAt)} · every part checked and complete</span></p>
      <table className="bk-table">
        <thead><tr><th scope="col"><span className="sr-only">What</span></th><th scope="col">In the file</th><th scope="col">In the app now</th></tr></thead>
        <tbody>
          {LINES.map(([label, ...keys]) => <tr key={label}><th scope="row">{label}</th><td>{pick(checked.counts, keys, 'file')}</td><td>{pick(checked.counts, keys, 'now')}</td></tr>)}
          <tr><th scope="row">Uploaded files</th><td>{checked.files.file}</td><td>{checked.files.now}</td></tr>
        </tbody>
      </table>
      {!checked.youCanSignIn && <p className="st-warn">Your own account is not in this file as an active faculty member. After restoring, sign in with a faculty account that was in the app when the file was made.</p>}
      {checked.older && <p className="ex-note">This backup is from an older version of the app. It is brought up to date as it is restored.</p>}
      {!checked.photos && <p className="ex-note">This file has no proctoring photos. Photos now on the server stay.</p>}
      <p className="ex-note">The app will become exactly what is in the file. <b>First, a copy of what is in the app now is downloaded to this computer</b>, so nothing is lost even if you picked the wrong file. Do this when nobody is taking a quiz.</p>
      <Field label="Type RESTORE to continue"><input value={word} onChange={(e) => setWord(e.target.value.toUpperCase())} autoComplete="off" spellCheck="false" disabled={Boolean(working)} /></Field>
      {working && <p className="ex-note" role="status">{working}</p>}
      <ErrorNote>{error}</ErrorNote>
      <div className="actions">
        <button type="button" className="btn btn-soft" onClick={cancel} disabled={Boolean(working)}>Cancel</button>
        <button type="button" className="btn btn-danger clay" onClick={restore} disabled={Boolean(working) || word !== 'RESTORE'}><RotateCcw aria-hidden="true" />Save a copy, then restore</button>
      </div>
    </section>
  );
}

export function Backup() {
  const [tab, setTab] = useState('down');
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/backup').then(setSummary).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader eyebrow={!summary ? 'Faculty' : summary.lastAt ? `Last downloaded ${when(summary.lastAt)}` : 'Not downloaded yet'} title="Backup" />
      <div className="tabs neu-in" role="tablist" aria-label="Backup">
        <button type="button" role="tab" aria-selected={tab === 'down'} onClick={() => setTab('down')} disabled={busy}>Download</button>
        <button type="button" role="tab" aria-selected={tab === 'up'} onClick={() => setTab('up')} disabled={busy}>Upload</button>
      </div>
      {tab === 'down' && (
        <>
          <ErrorNote>{error}</ErrorNote>
          {!summary && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
          {summary && <DownloadPanel summary={summary} onDone={load} />}
        </>
      )}
      {tab === 'up' && <UploadPanel onBusy={setBusy} />}
    </>
  );
}
