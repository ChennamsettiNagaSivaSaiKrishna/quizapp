// Students: their labs; while one is open, screenshots for each problem and any extra work.
import { ArrowLeft, FlaskConical, ImagePlus, Send, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { pressMain } from '../../lib/pressMain.js';
import { MAX_PICTURES, preparePicture } from '../coding/pictures.js';
import { when } from '../quizzes/format.js';
import { Tag } from '../teams/parts.jsx';
import { at, clock, SHOTS, span, StateTag, useNow } from './parts.jsx';

/** Screenshots and a note, for a problem or as extra work. */
function SendSheet({ title, path, needNote = false, onClose, onSent }) {
  const [pictures, setPictures] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const held = useRef([]);
  held.current = pictures;
  useEffect(() => () => held.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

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
  const send = async (event) => {
    event.preventDefault();
    if (!pictures.length) return setError('Add at least one screenshot');
    if (needNote && !note.trim()) return setError('Say in a few words what it is');
    setBusy(true);
    setError('');
    try {
      onSent(await api(path, { method: 'POST', body: { pictures: pictures.map(({ data }) => ({ data })), note } }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title={title} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={send} noValidate>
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
            {pictures.map((p, i) => (
              <li key={p.preview}><img src={p.preview} alt={`Screenshot ${i + 1}`} /><button type="button" onClick={() => { URL.revokeObjectURL(p.preview); setPictures(pictures.filter((x) => x !== p)); }} disabled={busy} aria-label={`Remove screenshot ${i + 1}`}><X /></button></li>
            ))}
          </ul>
        )}
        <Field label={needNote ? 'What is it?' : 'Note (optional)'}><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={needNote ? 'Tried it with a while loop' : ''} /></Field>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy || reading}><Send aria-hidden="true" />{busy ? 'Sending…' : 'Send'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

function Pictures({ ids }) {
  return ids.length ? <div className="lb-pics small">{ids.map((id, i) => <a key={id} href={`${SHOTS.student}/${id}`} target="_blank" rel="noopener noreferrer"><img src={`${SHOTS.student}/${id}`} alt={`Your screenshot ${i + 1}`} loading="lazy" /></a>)}</div> : null;
}

function workTag(p) {
  if (!p.work) return <Tag>{p.marks} marks</Tag>;
  if (p.work.status === 'checked') return <Tag kind="good">{p.work.marks} / {p.marks}</Tag>;
  if (p.work.status === 'back') return <Tag kind="bad">Sent back</Tag>;
  return <Tag kind="warn">Sent, being checked</Tag>;
}

function LabView({ lab, now, onBack, onChange }) {
  const [tab, setTab] = useState('problems');
  const [sending, setSending] = useState(null);
  const open = lab.state === 'open' && new Date(lab.closesAt).getTime() > now;
  const sent = lab.problems.filter((p) => p.work && p.work.status !== 'back').length;
  const waiting = lab.problems.filter((p) => p.work?.status === 'sent').length;

  return (
    <>
      <PageHeader eyebrow={<button type="button" className="lb-back" onClick={onBack}><ArrowLeft aria-hidden="true" />All labs</button>} title={lab.title} />
      {open && <div className="panel clay lb-timer open"><div><small>Closes in</small><strong className="lb-big" role="timer">{clock(new Date(lab.closesAt).getTime() - now)}</strong></div><small>{sent} of {lab.problems.length} sent</small></div>}
      {lab.state === 'upcoming' && <div className="panel clay lb-timer"><div><strong>Opens {span(lab)}</strong><small>Uploads start when it opens.</small></div></div>}
      {!open && lab.state !== 'upcoming' && (
        <div className="panel clay lb-timer closed">
          <div><strong>The lab closed at {at(lab.closesAt)}</strong><small>Uploads are no longer accepted.</small></div>
          <div className="lb-score"><b>{lab.total} / {lab.max}</b><small>{plural(lab.checked, 'marked')} · {waiting} waiting · {lab.problems.length - sent} not sent</small></div>
        </div>
      )}
      <div className="tabs neu-in" role="tablist" aria-label="Lab">
        <button type="button" role="tab" aria-selected={tab === 'problems'} onClick={() => setTab('problems')}>Problems · {lab.problems.length}</button>
        {(lab.extraOk || lab.extras.length > 0) && <button type="button" role="tab" aria-selected={tab === 'extra'} onClick={() => setTab('extra')}>Extra · {lab.extras.length}</button>}
      </div>
      {tab === 'problems' && (
        <section className="panel clay lb-panel">
          {lab.problems.map((p) => (
            <article key={p.id} className="tm-box lb-work">
              <div className="lb-row"><strong>{p.position + 1}. {p.title}</strong>{workTag(p)}</div>
              {p.description && <p className="lb-text">{p.description}</p>}
              {p.work?.reason && <p className="st-warn">Sent back: {p.work.reason}</p>}
              {p.work && <><small className="ex-note">Sent {when(p.work.sentAt)}{p.work.note ? ` · “${p.work.note}”` : ''}</small><Pictures ids={p.work.shots} /></>}
              {open && p.work?.status !== 'checked' && (
                <button type="button" className={`btn btn-sm self-start ${p.work && p.work.status !== 'back' ? 'btn-soft' : 'btn-primary clay'}`} onClick={() => setSending({ title: p.title, path: `/lab/${lab.id}/problems/${p.id}` })} aria-label={`${p.work ? 'Send again' : 'Upload screenshots'}: ${p.title}`}>
                  <Upload aria-hidden="true" />{p.work ? 'Send again' : 'Upload screenshots'}
                </button>
              )}
            </article>
          ))}
        </section>
      )}
      {tab === 'extra' && (
        <section className="panel clay lb-panel">
          <p className="ex-note">Anything else you did in this lab. Your faculty sees it with your work.</p>
          {open && lab.extraOk && <button type="button" className="btn btn-primary clay self-start" onClick={() => setSending({ title: 'Extra work', path: `/lab/${lab.id}/extra`, needNote: true })}><ImagePlus aria-hidden="true" />Add extra work</button>}
          {lab.extras.map((x) => <div key={x.id} className="tm-box lb-work"><small className="ex-note">{at(x.sentAt)}{x.note ? ` · ${x.note}` : ''}</small><Pictures ids={x.shots} /></div>)}
          {!lab.extras.length && <p className="ex-note">Nothing yet.</p>}
        </section>
      )}
      {sending && <SendSheet {...sending} onClose={() => setSending(null)} onSent={(data) => { setSending(null); onChange(data); }} />}
    </>
  );
}

export function StudentLab() {
  const [data, setData] = useState(null);
  const [readAt, setReadAt] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');
  const take = useCallback((next) => {
    setData(next);
    setReadAt(Date.now());
  }, []);
  const load = useCallback(() => api('/lab').then(take).catch((err) => setError(err.message)), [take]);
  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);
  const now = useNow(data?.now, readAt);

  const lab = data?.items.find((l) => l.id === openId);
  if (lab) return <LabView lab={lab} now={now} onBack={() => setOpenId(null)} onChange={take} />;
  const order = { open: 0, upcoming: 1, closed: 2 };
  const labs = [...(data?.items ?? [])].sort((a, b) => order[a.state] - order[b.state]);
  return (
    <>
      <PageHeader title="Lab" />
      <ErrorNote>{error}</ErrorNote>
      {data && !labs.length && <EmptyState icon={FlaskConical} title="No labs yet">When your faculty sets a lab, it shows here.</EmptyState>}
      {labs.length > 0 && (
        <section className="panel clay lb-panel">
          {labs.map((l) => (
            <div key={l.id} className="tm-line lb-line" data-tap onClick={pressMain}>
              <FlaskConical aria-hidden="true" />
              <div>
                <button type="button" className="tm-link" data-main onClick={() => setOpenId(l.id)}>{l.title}</button>
                <small>{span(l)} · {plural(l.problems.length, 'problem')}</small>
              </div>
              <div className="lb-line-end">
                <StateTag lab={l} now={now} />
                {l.state === 'closed' && <small>{l.total} / {l.max}</small>}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

/** On Home, while a lab is open. */
export function OpenLabCard() {
  const [labs, setLabs] = useState([]);
  const [readAt, setReadAt] = useState(0);
  const [serverNow, setServerNow] = useState(null);
  useEffect(() => {
    const load = () => api('/lab').then((d) => { setLabs(d.items.filter((l) => l.state === 'open')); setServerNow(d.now); setReadAt(Date.now()); }).catch(() => {});
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    return () => clearInterval(timer);
  }, []);
  const now = useNow(serverNow, readAt);
  const open = labs.filter((l) => new Date(l.closesAt).getTime() > now);
  if (!open.length) return null;
  return open.map((l) => (
    <Link key={l.id} className="panel clay lb-timer open lb-home" to="/student/lab">
      <div><strong>{l.title} is open</strong><small>Closes in {clock(new Date(l.closesAt).getTime() - now)}</small></div>
      <span className="btn btn-primary btn-sm clay">Open</span>
    </Link>
  ));
}
