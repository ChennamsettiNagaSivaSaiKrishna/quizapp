// A student's panels: read a problem, upload screenshots of a solve, and see what was sent.
import { Check, ImagePlus, Send, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { API, api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';
import { MAX_PICTURES, preparePicture } from './pictures.js';
import { OpenLink } from './parts.jsx';

export function ReadSheet({ item, onClose, onSolved }) {
  const canSend = !item.auto && item.status !== 'solved' && item.status !== 'waiting';
  return (
    <Sheet title={item.title} onClose={onClose}>
      <p className="cd-text">{item.description}</p>
      <div className="tm-actions">
        {item.url && <OpenLink item={item} />}
        {canSend && <button type="button" className="btn btn-primary btn-sm clay" onClick={onSolved}><Upload aria-hidden="true" />I solved it</button>}
      </div>
    </Sheet>
  );
}

export function UploadSheet({ item, onClose, onSaved }) {
  const [pictures, setPictures] = useState([]);
  const [url, setUrl] = useState(item.proofUrl ?? '');
  const [note, setNote] = useState(item.note ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');

  // The little previews are freed when the panel closes.
  const held = useRef([]);
  held.current = pictures;
  useEffect(() => () => held.current.forEach((picture) => URL.revokeObjectURL(picture.preview)), []);

  const choose = async (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    setError(pictures.length + files.length > MAX_PICTURES ? `At most ${MAX_PICTURES} screenshots` : '');
    setReading(true);
    for (const file of files.slice(0, MAX_PICTURES - pictures.length)) {
      try {
        const picture = await preparePicture(file);
        setPictures((now) => [...now, picture].slice(0, MAX_PICTURES));
      } catch (err) {
        setError(err.message);
      }
    }
    setReading(false);
  };
  const drop = (picture) => {
    URL.revokeObjectURL(picture.preview);
    setPictures((now) => now.filter((other) => other !== picture));
    setError('');
  };

  const send = async (event) => {
    event.preventDefault();
    if (!pictures.length) return setError('Add at least one screenshot');
    setBusy(true);
    setError('');
    try {
      const body = { pictures: pictures.map(({ data, source }) => ({ data, source })), url, note, ...(code.trim() ? { code } : {}) };
      onSaved(await api(`/practice/problems/${item.id}/solved`, { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title={item.title} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={send} noValidate>
        {item.codeCheck && (
          <>
            <label className="field">
              Your code (Python)
              <textarea className="area neu-in cd-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={20000} rows={7} spellCheck={false} autoCapitalize="off" autoCorrect="off" />
            </label>
            <p className="ex-note">Paste the code from your screenshot. It is run on your faculty's test cases; your name and roll number printed first are fine.</p>
          </>
        )}
        {pictures.length < MAX_PICTURES && (
          <label className="cd-drop">
            <ImagePlus aria-hidden="true" />
            {reading ? 'Reading…' : 'Choose screenshots'}
            <small>Up to {MAX_PICTURES} · PNG, JPG or WebP</small>
            <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={choose} disabled={busy || reading} />
          </label>
        )}
        {pictures.length > 0 && (
          <ul className="cd-thumbs">
            {pictures.map((picture, at) => (
              <li key={picture.preview}>
                <img src={picture.preview} alt={`Screenshot ${at + 1}: ${picture.name}`} />
                <button type="button" onClick={() => drop(picture)} disabled={busy} aria-label={`Remove screenshot ${at + 1}`}><X /></button>
              </li>
            ))}
          </ul>
        )}
        <Field label="Link (optional)"><input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" maxLength={500} placeholder="Your submission, if the site has one" /></Field>
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        <p className="ex-note">
          {item.overdue
            ? `The deadline has passed. This is late work: your faculty must approve it before you get ${item.xp} XP.`
            : `${item.fromLead && item.from !== 'you' ? 'Your team lead looks first, then your faculty. ' : 'Your faculty looks at these. '}You get ${item.xp} XP when faculty confirm.`}
        </p>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy || reading}><Send aria-hidden="true" />{busy ? 'Sending…' : 'Send for check'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

export function SentSheet({ item, onClose, onReplace }) {
  return (
    <Sheet title={item.title} onClose={onClose}>
      <p className="ex-note">
        <Check aria-hidden="true" className="cd-inline" /> {item.stage === 'late' ? 'Sent late. Waiting for your faculty to approve it.' : `Sent. Waiting for your ${item.stage === 'lead' ? 'team lead' : 'faculty'}.`}
      </p>
      {item.shots.map((id, at) => (
        <a key={id} href={`${API}/practice/shots/${id}`} target="_blank" rel="noopener noreferrer">
          <img className="cd-big" src={`${API}/practice/shots/${id}`} alt={`Your screenshot ${at + 1}`} />
        </a>
      ))}
      {!item.shots.length && <p className="ex-note">No screenshot is kept for this one.</p>}
      {item.note && <p className="cd-text">{item.note}</p>}
      {item.proofUrl && <a className="cd-proof" href={item.proofUrl} target="_blank" rel="noopener noreferrer">{item.proofUrl.replace(/^https?:\/\//, '')}</a>}
      <button type="button" className="btn btn-soft btn-sm self-start" onClick={onReplace}><Upload aria-hidden="true" />Send different screenshots</button>
    </Sheet>
  );
}
