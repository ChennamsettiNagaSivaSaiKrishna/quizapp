// The team's links and files in one place.
import { Download, ExternalLink, FileText, Link2, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { API, api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';
import { pressMain } from '../../lib/pressMain.js';

export const FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.zip,.txt,.md,.csv';

export const size = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${Number((bytes / 1024 / 1024).toFixed(1))} MB`);

export function LinkForm({ teamId, onClose, onSaved }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    if (!url.trim()) return setError('Paste the link');
    setBusy(true);
    setError('');
    try {
      onSaved(await api(`/workspace/${teamId}/resources/link`, { method: 'POST', body: { url, title } }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title="Add a link" onClose={onClose} busy={busy} center>
      <form className="form" onSubmit={save} noValidate>
        <Field label="Link"><input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" maxLength={500} placeholder="github.com/…" /></Field>
        <Field label="Title (optional)"><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></Field>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Plus aria-hidden="true" />Add</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

export function Resources({ space, onSaved, onError }) {
  const [kind, setKind] = useState('all');
  const [busy, setBusy] = useState(false);
  const base = `/workspace/${space.team.id}/resources`;
  const { storage, resources } = space;
  const links = resources.filter((item) => item.kind === 'link');
  const files = resources.filter((item) => item.kind === 'file');
  const shown = kind === 'link' ? links : kind === 'file' ? files : resources;

  const run = async (path, method, body) => {
    setBusy(true);
    onError('');
    try {
      onSaved(await api(`${base}${path}`, { method, body }));
    } catch (err) {
      onError(err.message);
    }
    setBusy(false);
  };

  return (
    <>
      <p className="ex-note">{size(storage.used)} of {size(storage.limit)} used by files. One file can be up to {size(storage.fileLimit)}.</p>
      <div className="chips-row" role="group" aria-label="Which resources">
        {[['all', 'All', resources.length], ['link', 'Links', links.length], ['file', 'Files', files.length]].map(([id, label, count]) => (
          <button key={id} type="button" className="fchip" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}<b>{count}</b></button>
        ))}
      </div>
      <section className="panel clay tm-panel" aria-labelledby="resources-heading">
        <h2 id="resources-heading">Resources</h2>
        {!shown.length && <p className="ex-note">Nothing here yet. Add the links and files your team keeps looking for.</p>}
        {shown.map((item) => {
          const Icon = item.pinned ? Pin : item.kind === 'link' ? Link2 : FileText;
          return (
            <div key={item.id} className="tm-line tm-resource" data-tap onClick={pressMain}>
              <Icon aria-hidden="true" />
              <div>
                <strong>{item.title}</strong>
                <small>
                  {item.pinned ? 'Pinned · ' : ''}
                  {item.kind === 'file' ? `File · ${size(item.bytes)}` : item.url.replace(/^https?:\/\//, '')}
                  {item.addedByName ? ` · ${item.addedByName}` : ''}
                </small>
              </div>
              {item.kind === 'file'
                ? <a className="btn btn-soft btn-sm" data-main href={`${API}${base}/${item.id}/file`} download={item.fileName} aria-label={`Download ${item.title}`}><Download aria-hidden="true" />Download</a>
                : <a className="btn btn-soft btn-sm" data-main href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.title}`}><ExternalLink aria-hidden="true" />Open</a>}
              {space.you.manage && (
                <button type="button" className="icon-btn" disabled={busy} onClick={() => run(`/${item.id}`, 'PATCH', { pinned: !item.pinned })} aria-label={`${item.pinned ? 'Unpin' : 'Pin'} ${item.title}`}>
                  {item.pinned ? <PinOff /> : <Pin />}
                </button>
              )}
              {item.canRemove && (
                <button type="button" className="icon-btn danger" disabled={busy} onClick={() => window.confirm(`Remove ${item.title}?`) && run(`/${item.id}`, 'DELETE')} aria-label={`Remove ${item.title}`}>
                  <Trash2 />
                </button>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
