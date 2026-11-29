// Topics to learn: who has each one, who has finished, and what they wrote.
import { BookOpen, Check, ExternalLink, Pencil, Send, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { Bar, shortDay, Tag } from './parts.jsx';
import { pressMain } from '../../lib/pressMain.js';

const MAX_LINKS = 5;
const first = (name) => name.split(' ')[0];

function who(topic, members) {
  const current = topic.learners.filter((l) => members.has(l.id));
  if (current.length > 3 && current.length === members.size) return 'Everyone';
  if (current.length > 3) return `${current.length} members`;
  return current.map((l) => first(l.name)).join(', ') || 'Nobody left';
}

function Progress({ topic }) {
  if (topic.total && topic.learnt === topic.total) return <Tag kind="good" icon={Check}>All learnt</Tag>;
  if (!topic.learnt) return <Tag kind={topic.overdue ? 'warn' : ''}>{topic.overdue ? 'Overdue' : 'Not started'}</Tag>;
  return <Tag kind={topic.overdue ? 'warn' : 'info'}>{topic.learnt} of {topic.total} learnt</Tag>;
}

export function TopicForm({ space, topic = null, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: topic?.title ?? '',
    details: topic?.details ?? '',
    due: topic?.due ?? '',
    links: topic?.links.length ? topic.links : [''],
  });
  const [learners, setLearners] = useState(() => new Set(topic?.learners.map((l) => l.id).filter((id) => space.members.some((m) => m.id === id)) ?? []));
  const [problems, setProblems] = useState(() => new Set(topic?.problems.map((p) => p.id) ?? []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((now) => ({ ...now, [key]: e.target.value }));
  const everyone = learners.size === space.members.length;

  const toggle = (id) => setLearners((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const save = async (event) => {
    event.preventDefault();
    if (!form.title.trim()) return setError('Name the topic');
    if (!learners.size) return setError('Choose who learns it');
    setBusy(true);
    setError('');
    try {
      const base = `/workspace/${space.team.id}/topics`;
      onSaved(await api(topic ? `${base}/${topic.id}` : base, { method: topic ? 'PATCH' : 'POST', body: { ...form, learnerIds: [...learners], problemIds: [...problems] } }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title={topic ? 'Change topic' : 'New topic'} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={save} noValidate>
        <Field label="Topic"><input value={form.title} onChange={set('title')} maxLength={160} /></Field>
        <label className="field">
          Why it matters (optional)
          <textarea className="area neu-in" value={form.details} onChange={set('details')} maxLength={2000} rows={3} />
        </label>
        {form.links.map((link, i) => (
          // The boxes only ever grow, so their place in the list is a safe key.
          <Field key={i} label={`Link ${i + 1} (optional)`}>
            <input value={link} inputMode="url" maxLength={500} onChange={(e) => setForm((now) => ({ ...now, links: now.links.map((item, at) => (at === i ? e.target.value : item)) }))} />
          </Field>
        ))}
        {form.links.length < MAX_LINKS && <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => setForm((now) => ({ ...now, links: [...now.links, ''] }))}>Add another link</button>}
        <fieldset className="tm-pickers">
          <legend>Who learns it</legend>
          <label className="check"><input type="checkbox" checked={everyone} onChange={() => setLearners(new Set(everyone ? [] : space.members.map((m) => m.id)))} />Everyone</label>
          {space.members.map((m) => <label key={m.id} className="check"><input type="checkbox" checked={learners.has(m.id)} onChange={() => toggle(m.id)} />{m.name}</label>)}
        </fieldset>
        {space.bank.length > 0 && (
          <fieldset className="tm-pickers tm-bank">
            <legend>Coding problems (optional)</legend>
            {space.bank.map((p) => (
              <label key={p.id} className="check">
                <input type="checkbox" checked={problems.has(p.id)} onChange={() => setProblems((now) => {
                  const next = new Set(now);
                  if (!next.delete(p.id)) next.add(p.id);
                  return next;
                })} />
                {p.title} ({p.platform})
              </label>
            ))}
          </fieldset>
        )}
        <Field label="Due (optional)"><input type="date" value={form.due} onChange={set('due')} /></Field>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Send aria-hidden="true" />{topic ? 'Save topic' : 'Create topic'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

function TopicSheet({ space, topic, onClose, onSaved }) {
  const [note, setNote] = useState(topic.myNote ?? '');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/workspace/${space.team.id}/topics/${topic.id}`;

  const run = async (path, method, body) => {
    setBusy(true);
    setError('');
    try {
      onSaved(await api(`${base}${path}`, { method, body }));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  const learnt = (event) => {
    event.preventDefault();
    if (!note.trim()) return setError('Write a line on what you learnt');
    return run('/learnt', 'POST', { learnt: true, note });
  };
  const remove = async () => {
    if (!window.confirm('Remove this topic and what was written on it?')) return;
    await run('', 'DELETE');
    onClose();
  };

  if (editing) return <TopicForm space={space} topic={topic} onClose={() => setEditing(false)} onSaved={(next) => { onSaved(next); setEditing(false); }} />;

  return (
    <Sheet title={topic.title} onClose={onClose} busy={busy}>
      <div className="tm-flags">
        <Progress topic={topic} />
        {topic.due && <Tag>Due {shortDay(topic.due)}</Tag>}
      </div>
      {topic.details && <p className="tm-text">{topic.details}</p>}
      {topic.links.length > 0 && (
        <ul className="tm-links">
          {topic.links.map((link) => (
            <li key={link}><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{link.replace(/^https?:\/\//, '')}</a></li>
          ))}
        </ul>
      )}
      {topic.problems.length > 0 && (
        <>
          <h3 className="tm-sub">Coding problems</h3>
          <ul className="tm-links">
            {topic.problems.map((p) => (
              <li key={p.id}>
                {p.url
                  ? <a href={p.url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{p.title}</a>
                  : <span>{p.title}</span>}
                <span className="ex-note"> {p.url ? p.platform : 'Written problem, read it under Coding'} · {p.solved} of {p.of} solved{p.mine === 'solved' ? ', including you' : ''}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <ErrorNote>{error}</ErrorNote>

      {topic.mine && (
        <form className="form" onSubmit={learnt} noValidate>
          <label className="field">
            What you learnt
            <textarea className="area neu-in" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} />
          </label>
          <div className="tm-actions">
            <button type="submit" className="btn btn-primary btn-sm clay" disabled={busy}><Check aria-hidden="true" />{topic.iLearnt ? 'Save what I wrote' : 'I learnt it'}</button>
            {topic.iLearnt && <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => run('/learnt', 'POST', { learnt: false })}><Undo2 aria-hidden="true" />Not yet after all</button>}
          </div>
        </form>
      )}

      <h3 className="tm-sub">Learners</h3>
      <ul className="tm-thread">
        {topic.learners.map((l) => (
          <li key={l.id} className="tm-box">
            <small>{l.name} · {l.learnt ? 'learnt it' : 'not yet'}</small>
            {l.note && <p className="tm-text">{l.note}</p>}
          </li>
        ))}
      </ul>

      {space.you.manage && (
        <div className="tm-actions">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setEditing(true)} disabled={busy}><Pencil aria-hidden="true" />Change</button>
          <button type="button" className="btn btn-soft btn-sm danger" onClick={remove} disabled={busy}><Trash2 aria-hidden="true" />Remove</button>
        </div>
      )}
    </Sheet>
  );
}

export function Learn({ space, onSaved }) {
  const [openId, setOpenId] = useState(null);
  const members = new Map(space.members.map((m) => [m.id, m]));
  const open = space.topics.find((topic) => topic.id === openId);
  const notes = space.topics
    .flatMap((topic) => topic.learners.filter((l) => l.learnt).map((l) => ({ ...l, topic: topic.title, key: `${topic.id}-${l.id}` })))
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 6);

  return (
    <>
      <section className="panel clay tm-panel" aria-labelledby="topics-heading">
        <h2 id="topics-heading">Topics</h2>
        {!space.topics.length && <p className="ex-note">{space.you.manage ? 'Make a topic, add links and choose who learns it.' : 'No topics yet.'}</p>}
        {space.topics.map((topic) => (
          <div key={topic.id} className="tm-line" data-tap onClick={pressMain}>
            <BookOpen aria-hidden="true" />
            <div>
              <button type="button" className="tm-link" data-main onClick={() => setOpenId(topic.id)}>{topic.title}</button>
              <small>
                {[who(topic, members), topic.links.length ? plural(topic.links.length, 'link') : '', topic.problems.length ? plural(topic.problems.length, 'coding problem') : '', topic.due ?`due ${shortDay(topic.due)}` : '', topic.mine ? (topic.iLearnt ? 'you learnt it' : 'yours to learn') : '']
                  .filter(Boolean).join(' · ')}
              </small>
            </div>
            <div className="tm-person"><Bar done={topic.learnt} total={topic.total} label={`${topic.title}: learnt`} /></div>
            <Progress topic={topic} />
          </div>
        ))}
      </section>
      {notes.length > 0 && (
        <section className="panel neu tm-panel" aria-labelledby="notes-heading">
          <h2 id="notes-heading">What they learnt</h2>
          {notes.map((item) => (
            <div key={item.key} className="tm-line">
              <div>
                <strong>{item.name} on {item.topic}</strong>
                <small className="tm-text">{item.note}</small>
              </div>
            </div>
          ))}
        </section>
      )}
      {open && <TopicSheet space={space} topic={open} onClose={() => setOpenId(null)} onSaved={onSaved} />}
    </>
  );
}
