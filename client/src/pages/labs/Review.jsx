// Faculty: the review. The same work seen two ways, chosen from a list: one student on one screen
// ("Student desk"), or one problem for everyone side by side ("Problem wall"). One tap saves a mark.
import { ChevronLeft, ChevronRight, Search, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { when } from '../quizzes/format.js';
import { Tag } from '../teams/parts.jsx';
import { scoreText, SHOTS, WORK_TEXT } from './parts.jsx';

const VIEWS = [['desk', 'Student desk'], ['wall', 'Problem wall']];
const VIEW_KEY = 'quiz.labReview';
const EXTRA_MAX = 100;
// Each card loads pictures, and a person may only ask the server so often.
const PER_PAGE = 12;

const savedView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'wall' ? 'wall' : 'desk';
  } catch {
    return 'desk';
  }
};

/** What one student sent: by problem, the extra pieces, the marks so far and what still waits. */
function summary(works, userId) {
  const own = works.filter((w) => w.userId === userId);
  const checked = own.filter((w) => w.status === 'checked');
  return {
    own,
    byProblem: new Map(own.filter((w) => w.problemId !== null).map((w) => [w.problemId, w])),
    extras: own.filter((w) => w.problemId === null),
    total: checked.filter((w) => w.problemId !== null).reduce((n, w) => n + w.marks, 0),
    extra: checked.filter((w) => w.problemId === null).reduce((n, w) => n + w.marks, 0),
    waiting: own.filter((w) => w.status === 'sent').length,
  };
}

/** Everyone who has matched since the filter was chosen, so marking never makes a row jump away. */
function useKept(ids, key) {
  const kept = useRef({ key: null, ids: new Set() });
  if (kept.current.key !== key) kept.current = { key, ids: new Set() };
  for (const id of ids) kept.current.ids.add(id);
  return kept.current.ids;
}

/** Screenshots, one large; the large one opens full size. */
function Shots({ work, label }) {
  const [at, setAt] = useState(0);
  const shown = Math.min(at, work.shots.length - 1);
  if (shown < 0) return <p className="ex-note">No screenshot is kept.</p>;
  const src = `${SHOTS.faculty}/${work.shots[shown]}`;
  return (
    <>
      <a className="rv-big" href={src} target="_blank" rel="noopener noreferrer" aria-label={`Open full size: ${label}, screenshot ${shown + 1}`}>
        <img src={src} alt={`${label}, screenshot ${shown + 1}`} loading="lazy" />
      </a>
      {work.shots.length > 1 && (
        <div className="rv-thumbs" role="group" aria-label={`Screenshots of ${label}`}>
          {work.shots.map((id, i) => (
            <button key={id} type="button" aria-pressed={i === shown} aria-label={`Screenshot ${i + 1}`} onClick={() => setAt(i)}><img src={`${SHOTS.faculty}/${id}`} alt="" loading="lazy" /></button>
          ))}
        </div>
      )}
    </>
  );
}

/** Marks for one sending. A problem has quick choices and can be sent back; extra work takes any 0 to 100. */
function Marker({ work, max, label, extra = false, onSaved, onStale }) {
  const marked = work.status === 'checked';
  const [typed, setTyped] = useState(marked ? String(work.marks) : '');
  const [reason, setReason] = useState(null); // null: not sending it back
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setTyped(work.status === 'checked' ? String(work.marks) : ''), [work.status, work.marks]);

  const act = async (path, body, patch) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(`/labs/works/${work.id}/${path}`, { method: 'POST', body });
      setReason(null);
      onSaved(work.id, patch);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) onStale();
    }
    setBusy(false);
  };
  const give = (marks) => act('marks', { marks, sentAt: work.sentAt }, { status: 'checked', marks, reason: null });
  const own = (event) => {
    event.preventDefault();
    if (typed.trim() === '') return;
    const marks = Number(typed);
    if (!Number.isInteger(marks) || marks < 0 || marks > max) return setError(`Give 0 to ${max} marks`);
    if (!marked || marks !== work.marks) give(marks);
    return undefined;
  };

  if (work.status === 'back') return <p className="st-warn">Sent back: {work.reason}</p>;
  return (
    <>
      <div className="rv-mark">
        {!extra && [...new Set([max, Math.floor(max / 2), 0])].map((value) => (
          <button key={value} type="button" className="fchip" aria-pressed={marked && work.marks === value} aria-label={`Give ${value} for ${label}`} disabled={busy} onClick={() => give(value)}>{value}</button>
        ))}
        <form onSubmit={own} noValidate>
          <span className="input-wrap neu-in">
            <input type="number" inputMode="numeric" min={0} max={max} value={typed} placeholder={extra ? '0–100' : 'Other'} aria-label={`${extra ? 'Extra marks' : 'Other marks'} for ${label}`} onChange={(e) => setTyped(e.target.value)} onBlur={own} />
          </span>
        </form>
        {!extra && (
          <button type="button" className="icon-btn" title="Send back" aria-label={`Send back ${label}`} aria-expanded={reason !== null} disabled={busy} onClick={() => setReason(reason === null ? '' : null)}><Undo2 aria-hidden="true" /></button>
        )}
      </div>
      {reason !== null && (
        <form className="rv-back" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) act('back', { reason }, { status: 'back', marks: null, reason: reason.trim() }); }}>
          <Field label="What is wrong"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus /></Field>
          <button type="submit" className="btn btn-danger btn-sm clay" disabled={busy || !reason.trim()}>Send back</button>
        </form>
      )}
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

const StateOf = ({ work, max }) => {
  if (!work) return <Tag>Not sent</Tag>;
  if (work.status === 'checked') return <Tag kind="good">{work.marks}{max ? ` / ${max}` : ''}</Tag>;
  return <Tag kind={work.status === 'back' ? 'bad' : 'warn'}>{WORK_TEXT[work.status]}</Tag>;
};

const sentLine = (work) => <small className="ex-note">Sent {when(work.sentAt)}{work.note ? ` · “${work.note}”` : ''}</small>;

/** One student: names on the left, a screenshot in the middle, every mark on the right. */
function Desk({ lab, works, people, show, filterKey, start, onSaved, onStale }) {
  const [chosen, setChosen] = useState(start);
  const [picked, setPicked] = useState({ student: null, key: null });
  const matching = people.filter((s) => {
    const mine = summary(works, s.id);
    return show === 'check' ? mine.waiting > 0 : mine.own.length > 0;
  });
  const kept = useKept([...matching.map((s) => s.id), ...(start ? [start] : [])], filterKey);
  const list = people.filter((s) => kept.has(s.id));
  const student = list.find((s) => s.id === chosen) ?? list[0];
  const place = list.indexOf(student);
  const move = useCallback((id) => setChosen(id), []);

  useEffect(() => {
    const press = (event) => {
      if (event.target.closest?.('input, textarea, select')) return;
      if (event.key === 'ArrowLeft' && place > 0) move(list[place - 1].id);
      if (event.key === 'ArrowRight' && place >= 0 && place < list.length - 1) move(list[place + 1].id);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

  const mine = student && summary(works, student.id);
  // The picture shown: the one picked, else the first waiting, else the first sent.
  const open = mine && ((picked.student === student.id && mine.own.find((w) => w.id === picked.key))
    || mine.own.find((w) => w.status === 'sent') || mine.own[0]);
  // What is on screen stays there when new uploads arrive.
  useEffect(() => {
    if (student && chosen !== student.id) setChosen(student.id);
    if (open && (picked.student !== student.id || picked.key !== open.id)) setPicked({ student: student.id, key: open.id });
  }, [student, chosen, open, picked]);

  if (!student) return <p className="ex-note">{show === 'check' ? 'Nothing is waiting for marks here. Choose “Everyone who sent” to look again.' : 'No one has sent anything yet.'}</p>;

  const openProblem = open && lab.problems.find((p) => p.id === open.problemId);
  const openTitle = !open ? '' : openProblem ? openProblem.title : 'Extra work';
  const pick = (work) => setPicked({ student: student.id, key: work.id });
  const saved = (id, patch) => {
    onSaved(id, patch);
    // On to the next one that waits.
    const next = mine.own.find((w) => w.id !== id && w.status === 'sent');
    setPicked({ student: student.id, key: next?.id ?? id });
  };

  return (
    <div className="rv-desk">
      <ul className="rv-list" aria-label="Students">
        {list.map((s) => {
          const { waiting } = summary(works, s.id);
          return (
            <li key={s.id}>
              <button type="button" aria-current={s.id === student.id} onClick={() => move(s.id)}>
                <span><strong>{s.name}</strong><small>{s.regId}</small></span>
                {waiting ? <Tag kind="warn">{waiting} left</Tag> : <Tag kind="good">✓</Tag>}
              </button>
            </li>
          );
        })}
      </ul>

      <section className="rv-view" aria-label="Screenshot">
        <strong>{student.name}{openTitle ? ` · ${openTitle}` : ''}</strong>
        {open ? <>{sentLine(open)}<Shots key={`${open.id}-${open.sentAt}`} work={open} label={`${student.name}, ${openTitle}`} /></> : <p className="ex-note">Nothing sent yet.</p>}
      </section>

      <div className="rv-marks">
        {lab.problems.map((p) => {
          const work = mine.byProblem.get(p.id);
          return (
            <section key={p.id} className={`tm-box rv-box${open && work?.id === open.id ? ' on' : ''}`} aria-label={p.title}>
              <div className="lb-row">
                {work ? <button type="button" className="tm-link" onClick={() => pick(work)}>{p.position + 1}. {p.title}</button> : <strong>{p.position + 1}. {p.title}</strong>}
                <StateOf work={work} max={p.marks} />
              </div>
              {work && <Marker key={`${work.id}-${work.sentAt}`} work={work} max={p.marks} label={`${student.name}, ${p.title}`} onSaved={saved} onStale={onStale} />}
            </section>
          );
        })}
        {mine.extras.map((work, i) => (
          <section key={work.id} className={`tm-box rv-box${open?.id === work.id ? ' on' : ''}`} aria-label={`Extra work ${i + 1}`}>
            <div className="lb-row">
              <button type="button" className="tm-link" onClick={() => pick(work)}>Extra work {mine.extras.length > 1 ? i + 1 : ''}</button>
              <StateOf work={work} />
            </div>
            {work.note && <small className="ex-note">“{work.note}”</small>}
            <Marker work={work} max={EXTRA_MAX} extra label={`${student.name}, extra work ${i + 1}`} onSaved={saved} onStale={onStale} />
          </section>
        ))}
        <p className="rv-total"><b>{scoreText(mine.total, lab.max, mine.extra)}</b></p>
        <div className="cd-steps">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => move(list[place - 1].id)} disabled={place <= 0}><ChevronLeft aria-hidden="true" />Previous</button>
          <span className="cd-note">{place + 1} of {list.length}</span>
          <button type="button" className="btn btn-primary btn-sm clay" onClick={() => move(list[place + 1].id)} disabled={place >= list.length - 1}>Next student<ChevronRight aria-hidden="true" /></button>
        </div>
      </div>
    </div>
  );
}

/** One problem (or the extra work) for everyone, side by side. */
function Wall({ lab, works, people, show, filterKey, onSaved, onStale }) {
  const [asked, setAsked] = useState(null); // a problem id, or 'extra'
  const [at, setAt] = useState({ key: '', page: 1 });
  const first = lab.problems.find((p) => works.some((w) => w.problemId === p.id && w.status === 'sent')) ?? lab.problems[0];
  const which = asked === 'extra' ? 'extra' : lab.problems.find((p) => p.id === asked)?.id ?? first?.id;
  const problem = lab.problems.find((p) => p.id === which);

  const order = new Map(people.map((s, i) => [s.id, i]));
  const here = works.filter((w) => order.has(w.userId) && (which === 'extra' ? w.problemId === null : w.problemId === which));
  const kept = useKept(here.filter((w) => show !== 'check' || w.status === 'sent').map((w) => w.id), `${filterKey}-${which}`);
  const cards = here.filter((w) => kept.has(w.id)).sort((a, b) => order.get(a.userId) - order.get(b.userId) || a.id - b.id);

  const pages = Math.max(1, Math.ceil(cards.length / PER_PAGE));
  const key = `${filterKey}-${which}`;
  const page = Math.min(at.key === key ? at.page : 1, pages);
  const turn = (n) => setAt({ key, page: n });
  // Which problem is on screen stays put while it is being marked.
  useEffect(() => {
    if (asked === null && which !== undefined) setAsked(which);
  }, [asked, which]);

  const waitingIn = (id) => works.filter((w) => order.has(w.userId) && w.status === 'sent' && (id === 'extra' ? w.problemId === null : w.problemId === id)).length;

  return (
    <>
      <div className="chips-row cd-wrap" role="group" aria-label="Which problem">
        {[...lab.problems.map((p, i) => [p.id, `P${i + 1}`, p.title]), ['extra', 'Extra', 'Extra work']].map(([id, short, title]) => (
          <button key={id} type="button" className="fchip" aria-pressed={which === id} title={title} onClick={() => setAsked(id)}>{short}{waitingIn(id) ? ` · ${waitingIn(id)}` : ''}</button>
        ))}
      </div>
      <h3 className="lb-h3">{problem ? `${problem.position + 1}. ${problem.title} · out of ${problem.marks}` : 'Extra work · 0 to 100 each'}</h3>
      {!cards.length && <p className="ex-note">{show === 'check' ? 'Nothing is waiting for marks here.' : 'Nothing sent here yet.'}</p>}
      <div className="rv-wall">
        {cards.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((work) => {
          const student = people[order.get(work.userId)];
          const mine = summary(works, student.id);
          const label = `${student.name}, ${problem ? problem.title : 'extra work'}`;
          return (
            <article key={work.id} className="tm-box rv-card" aria-label={label}>
              <div className="lb-row"><strong>{student.name}</strong><small className="ex-note">{scoreText(mine.total, lab.max, mine.extra)}</small></div>
              <div className="lb-row"><small className="ex-note">{student.regId}</small><StateOf work={work} max={problem?.marks} /></div>
              <Shots key={`${work.id}-${work.sentAt}`} work={work} label={label} />
              {work.note && <small className="ex-note">“{work.note}”</small>}
              <Marker key={`m${work.id}-${work.sentAt}`} work={work} max={problem ? problem.marks : EXTRA_MAX} extra={!problem} label={label} onSaved={onSaved} onStale={onStale} />
            </article>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="cd-steps">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => turn(page - 1)} disabled={page <= 1}><ChevronLeft aria-hidden="true" />Previous page</button>
          <span className="cd-note">Page {page} of {pages} · {plural(cards.length, 'upload')}</span>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => turn(page + 1)} disabled={page >= pages}>Next page<ChevronRight aria-hidden="true" /></button>
        </div>
      )}
    </>
  );
}

/** Pick a lab and a view. `start` ({ labId, studentId }) opens that student, from the lab's status table. */
export function LabReview({ labs, start }) {
  const opened = labs.filter((l) => l.state !== 'upcoming');
  const [labId, setLabId] = useState(() => (opened.find((l) => l.id === start?.labId) ?? opened.find((l) => l.toCheck) ?? opened[0])?.id);
  const [view, setView] = useState(savedView);
  const [show, setShow] = useState(start?.studentId ? 'all' : 'check');
  const [section, setSection] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null); // { lab, works }
  const [error, setError] = useState('');
  const saves = useRef(0);

  const load = useCallback(async () => {
    if (!labId) return;
    const before = saves.current;
    try {
      const [lab, sent] = await Promise.all([api(`/labs/${labId}`), api(`/labs/${labId}/works`)]);
      // A mark saved while this was on its way would be undone by it.
      if (before === saves.current) setData({ lab, works: sent.items });
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [labId]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  // New uploads show up by themselves while the lab runs.
  const running = data?.lab.state === 'open';
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 20_000);
    return () => clearInterval(timer);
  }, [running, load]);

  const onSaved = useCallback((id, patch) => {
    saves.current += 1;
    setData((now) => now && { ...now, works: now.works.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  }, []);

  const choose = (next) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* the choice just is not remembered */
    }
  };

  if (!opened.length) return <section className="panel clay lb-panel"><p className="ex-note">No lab has opened yet.</p></section>;
  const lab = data?.lab.id === Number(labId) ? data.lab : null;
  const sections = [...new Set((lab?.students ?? []).map((s) => s.section).filter(Boolean))].sort();
  const text = q.trim().toLowerCase();
  const people = (lab?.students ?? []).filter((s) => (!section || s.section === section) && (!text || s.name.toLowerCase().includes(text) || s.regId.toLowerCase().includes(text)));
  const filterKey = `${labId}|${show}|${section}|${text}`;
  const shared = { lab, works: data?.works, people, show, filterKey, onSaved, onStale: load };

  return (
    <section className="panel clay lb-panel rv">
      <div className="lb-grid">
        <Field label="View"><select value={view} onChange={(e) => choose(e.target.value)}>{VIEWS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>
        <Field label="Lab"><select value={labId} onChange={(e) => { setLabId(Number(e.target.value)); setSection(''); }}>{opened.map((l) => <option key={l.id} value={l.id}>{l.title}{l.toCheck ? ` · ${l.toCheck} to check` : ''}</option>)}</select></Field>
        <Field label="Show"><select value={show} onChange={(e) => setShow(e.target.value)}><option value="check">Work to check</option><option value="all">Everyone who sent</option></select></Field>
        {sections.length > 1 && <Field label="Section"><select value={section} onChange={(e) => setSection(e.target.value)}><option value="">All sections</option>{sections.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>}
        <Field label="Search" icon={Search}><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or roll no." /></Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {!lab && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {lab && view === 'desk' && <Desk key={labId} {...shared} start={start?.labId === lab.id ? start.studentId : null} />}
      {lab && view === 'wall' && <Wall key={labId} {...shared} />}
    </section>
  );
}
