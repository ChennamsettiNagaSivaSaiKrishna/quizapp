import { ArrowLeft, ArrowRight, Check, CircleAlert, Cloud, CloudOff, CircleCheck, ClipboardX, Eraser, EyeOff, Flag, FlagOff, Lock, Maximize, RotateCcw, Send, Smartphone, Timer, TriangleAlert, Users, VideoOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Sheet } from '../../../components/Sheet.jsx';
import { ErrorNote, plural } from '../../../components/ui.jsx';
import { CameraBox } from '../../../proctor/CameraBox.jsx';
import { leaveFullscreen } from '../../../proctor/screen.js';
import { useProctor } from '../../../proctor/useProctor.js';
import { clock } from '../format.js';
import { useExam } from './useExam.js';

// The four states a question can be in, with the colours the legend shows.
const STATES = [['ans', 'Answered'], ['seen', 'Not answered'], ['flag', 'Flagged'], ['new', 'Not visited']];
const STATE_NAME = Object.fromEntries(STATES);

const hasAnswer = (work, id) => work.answers[id] !== undefined && work.answers[id] !== '';
function stateOf(work, id) {
  if (work.flags.includes(id)) return 'flag';
  if (hasAnswer(work, id)) return 'ans';
  return work.visited.includes(id) ? 'seen' : 'new';
}

function useNow(ms) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

function Chip({ number, state, answered, current, onClick }) {
  return (
    <button
      type="button"
      className={`ex-chip ${state}${current ? ' cur' : ''}`}
      aria-current={current ? 'step' : undefined}
      aria-label={`Question ${number}, ${STATE_NAME[state].toLowerCase()}${state === 'flag' && answered ? ', answered' : ''}`}
      onClick={onClick}
    >
      {number}
      {state === 'flag' && answered && <i aria-hidden="true" />}
    </button>
  );
}

function Question({ question, number, total, work, onAnswer, children }) {
  const given = work.answers[question.id];
  return (
    <article className="ex-paper clay" aria-labelledby="ex-question">
      <div className="ex-meta"><span>Question {number} of {total}</span><span>1 mark</span></div>
      <h2 id="ex-question">{question.body}</h2>
      {question.kind === 'typed' && (
        <div className="ex-typed">
          <span className="input-wrap neu-in">
            <input aria-label="Your answer" value={given ?? ''} maxLength={300} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck="false"
              onChange={(e) => onAnswer(e.target.value)} />
          </span>
          <p className="ex-note">Spelling counts. Extra spaces do not.</p>
        </div>
      )}
      {question.kind !== 'typed' && (
        <div className={question.kind === 'tf' ? 'ex-tf' : 'ex-options'} role="group" aria-label="Options">
          {question.options.map((option, index) => {
            const on = given === option.i;
            return (
              <button key={option.i} type="button" className={`ex-option${on ? ' on clay' : ''}`} aria-pressed={on} onClick={() => onAnswer(option.i)}>
                {question.kind === 'mcq' && <b aria-hidden="true">{String.fromCharCode(65 + index)}</b>}
                <span>{option.text}</span>
                {on && <Check aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
      {children}
    </article>
  );
}

function SaveState({ saved }) {
  if (saved.state === 'offline') return <span className="ex-saved off" role="status"><CloudOff aria-hidden="true" />Offline. Will save when you reconnect.</span>;
  if (saved.state === 'failed') return <span className="ex-saved off" role="status"><CircleAlert aria-hidden="true" />Not saved yet. Retrying.</span>;
  if (saved.state === 'saving') return <span className="ex-saved"><Cloud aria-hidden="true" />Saving…</span>;
  return (
    <span className="ex-saved">
      <CircleCheck aria-hidden="true" />Saved{saved.at && ` ${saved.at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: false })}`}
    </span>
  );
}

const NOTICE_ICONS = { camera: VideoOff, noFace: EyeOff, manyFaces: Users, phone: Smartphone, lookAway: EyeOff, clipboard: ClipboardX };

function Notices({ list }) {
  return (
    <div className="pr-notices" role="status" aria-live="polite">
      {list.map(({ id, text, action }) => {
        const Icon = NOTICE_ICONS[id];
        return (
          <p key={id} className="pr-notice glass">
            <Icon aria-hidden="true" /><span>{text}</span>
            {action && <button type="button" className="btn btn-soft btn-sm" onClick={action}><RotateCcw aria-hidden="true" />Try again</button>}
          </p>
        );
      })}
    </div>
  );
}

export function ExamPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const onFinished = useCallback(() => {
    leaveFullscreen();
    navigate(`/student/results/${attemptId}`, { replace: true });
  }, [navigate, attemptId]);
  const { exam, work, limits, saved, error, submitting, change, flush, submit, report } = useExam(attemptId, onFinished);
  const proctoring = useProctor({ attemptId, exam });
  proctoring.onViolation(report);
  const covered = proctoring.fullscreen.required;
  const [filter, setFilter] = useState('all');
  const [review, setReview] = useState(false);
  const [warning, setWarning] = useState(false);
  const seen = useRef(0);
  const strip = useRef(null);
  const now = useNow(500);

  const remaining = limits.deadline ? Math.max(0, limits.deadline - now) : null;
  const locked = limits.unlockAt > now;
  const total = exam?.questions.length ?? 0;
  const at = work?.at ?? 0;
  const question = exam?.questions[at];

  const go = useCallback((index) => {
    change((current) => {
      const next = Math.min(Math.max(0, index), total - 1);
      return { ...current, at: next, visited: [...new Set([...current.visited, exam.questions[next].id])] };
    });
  }, [change, exam, total]);

  const answer = useCallback((value) => {
    change((current) => ({ ...current, answers: { ...current.answers, [question.id]: value } }));
  }, [change, question]);

  // Time is up: send what is there. The server adds a few seconds of grace.
  useEffect(() => {
    if (exam && remaining !== null && remaining <= 1000 && !submitting) {
      const timer = setTimeout(submit, error ? 3000 : 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [exam, remaining !== null && remaining <= 1000, submitting, submit, error]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new warning is shown as soon as it is counted.
  useEffect(() => {
    if (limits.violations > seen.current) {
      setWarning(true);
      navigator.vibrate?.([200, 100, 200]);
    }
    seen.current = limits.violations;
  }, [limits.violations]);

  // Keep the current number in view in the strip, without moving the page.
  useEffect(() => {
    const box = strip.current;
    const chip = box?.querySelector('[aria-current]');
    if (!chip) return;
    const left = chip.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + chip.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = left - box.clientWidth / 2;
  }, [at, filter, total]);

  useEffect(() => {
    const keys = (e) => {
      if (!question || review || warning || covered || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') go(at - 1);
      else if (e.key === 'ArrowRight') go(at + 1);
      else if (/^[1-6]$/.test(e.key) && question.options?.[Number(e.key) - 1]) answer(question.options[Number(e.key) - 1].i);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [question, at, go, answer, review, warning, covered]);

  // Back in fullscreen: the cover has already said what the warning was.
  useEffect(() => {
    if (covered) setWarning(false);
  }, [covered, limits.violations]);

  if (!exam || !work) {
    return (
      <main className="ex-page" id="main">
        {error ? <ErrorNote>{error}</ErrorNote> : <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading your paper</span></div>}
        {error && <button type="button" className="btn btn-soft" onClick={() => { leaveFullscreen(); navigate('/student/quizzes'); }}>Back to quizzes</button>}
      </main>
    );
  }

  const states = exam.questions.map((item) => stateOf(work, item.id));
  const count = (state) => states.filter((value) => value === state).length;
  const answered = exam.questions.filter((item) => hasAnswer(work, item.id)).length;
  const flagged = work.flags.includes(question.id);
  const watched = exam.quiz.proctored !== 'off';
  const { maxViolations } = exam.rules;
  const tone = remaining < 60_000 ? ' red' : remaining < 300_000 ? ' amber' : '';
  const unlockText = `Submit unlocks in ${clock(limits.unlockAt - now)}`;

  const next = () => {
    flush();
    if (at < total - 1) go(at + 1);
    else setReview(true);
  };
  const clear = () => change((current) => {
    const answers = { ...current.answers };
    delete answers[question.id];
    return { ...current, answers };
  });
  const flag = () => change((current) => ({ ...current, flags: flagged ? current.flags.filter((id) => id !== question.id) : [...current.flags, question.id] }));
  const jump = (index) => {
    setReview(false);
    go(index);
  };
  const numbers = (list) => (
    <div className="ex-nums">
      {list.map(({ item, index }) => <Chip key={item.id} number={index + 1} state={states[index]} answered={hasAnswer(work, item.id)} onClick={() => jump(index)} />)}
    </div>
  );
  const indexed = exam.questions.map((item, index) => ({ item, index }));
  const unanswered = indexed.filter(({ item }) => !hasAnswer(work, item.id));
  const marked = indexed.filter(({ item }) => work.flags.includes(item.id));

  return (
    <main className="ex-page" id="main">
      <header className="ex-top glass">
        <div className="ex-title">
          <small>{exam.quiz.subject || 'Quiz'}</small>
          <h1>{exam.quiz.title}</h1>
        </div>
        <SaveState saved={saved} />
        <span className={`ex-timer clay${tone}`} role="timer" aria-label="Time left"><Timer aria-hidden="true" />{clock(remaining ?? 0)}</span>
        {locked
          ? <button type="button" className="btn btn-soft btn-sm" disabled><Lock aria-hidden="true" />{unlockText}</button>
          : <button type="button" className="btn btn-primary btn-sm clay" onClick={() => setReview(true)} disabled={submitting}>{submitting ? 'Submitting…' : 'Review & submit'}</button>}
      </header>
      <p className="sr-only" role="status">{remaining !== null && remaining < 60_000 ? 'Less than one minute left' : remaining !== null && remaining < 300_000 ? 'Less than five minutes left' : ''}</p>
      <ErrorNote>{error}</ErrorNote>
      <Notices list={proctoring.notices} />
      {proctoring.fullscreen.offer && (
        <p className="pr-notice glass">
          <Maximize aria-hidden="true" /><span>This quiz runs in fullscreen. Leaving it is recorded.</span>
          <button type="button" className="btn btn-soft btn-sm" onClick={proctoring.fullscreen.enter}>Enter fullscreen</button>
        </p>
      )}

      {!covered && (
      <>
      <div className="ex-filters" role="group" aria-label="Show questions">
        <button type="button" className="fchip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All<b>{total}</b></button>
        {STATES.map(([id, label]) => (
          <button key={id} type="button" className="fchip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            <span className={`ex-key ${id}`} aria-hidden="true" />{label}<b>{count(id)}</b>
          </button>
        ))}
      </div>
      <nav className="ex-strip" aria-label="Questions" ref={strip}>
        {indexed.filter(({ index }) => filter === 'all' || states[index] === filter).map(({ item, index }) => (
          <Chip key={item.id} number={index + 1} state={states[index]} answered={hasAnswer(work, item.id)} current={index === at} onClick={() => go(index)} />
        ))}
        {filter !== 'all' && !count(filter) && <span className="ex-note">No questions here</span>}
      </nav>
      </>
      )}

      <div className={`ex-body${proctoring.camera ? ' watched' : ''}`}>
        {covered ? (
          <section className="pr-cover" aria-labelledby="pr-cover-title">
            <span className="clay" aria-hidden="true"><Maximize /></span>
            <h2 id="pr-cover-title">{limits.violations ? 'Return to fullscreen to carry on' : 'This quiz runs in fullscreen'}</h2>
            <p className="ex-note">
              {limits.violations > 0 && `Warning ${limits.violations} of ${maxViolations}. ${limits.violations >= maxViolations - 1 ? 'The next one submits your paper.' : `Warning ${maxViolations} submits your paper.`} `}
              The clock keeps running.
            </p>
            <button type="button" className="btn btn-primary clay" onClick={proctoring.fullscreen.enter}><Maximize aria-hidden="true" />{limits.violations ? 'Return to fullscreen' : 'Enter fullscreen'}</button>
          </section>
        ) : (
        <Question question={question} number={at + 1} total={total} work={work} onAnswer={answer}>
          <div className="ex-foot">
            <button type="button" className="btn btn-soft btn-sm" onClick={clear} disabled={!hasAnswer(work, question.id)}><Eraser aria-hidden="true" /><span>Clear response</span></button>
            <button type="button" className="btn btn-soft btn-sm" onClick={flag} aria-pressed={flagged}>
              {flagged ? <FlagOff aria-hidden="true" /> : <Flag aria-hidden="true" />}<span>{flagged ? 'Remove flag' : 'Flag for review'}</span>
            </button>
            <span className="ex-gap" />
            <button type="button" className="btn btn-soft btn-sm" onClick={() => go(at - 1)} disabled={at === 0}><ArrowLeft aria-hidden="true" /><span>Previous</span></button>
            <button type="button" className="btn btn-primary btn-sm clay" onClick={next}>{at < total - 1 ? 'Save & next' : 'Save & review'}<ArrowRight aria-hidden="true" /></button>
          </div>
        </Question>
        )}
        <aside className="ex-side neu" aria-label="Progress">
          {proctoring.camera && (
            <div className="pr-watch">
              <CameraBox stream={proctoring.camera.stream} videoRef={proctoring.camera.videoRef} label={proctoring.camera.status.text} ok={proctoring.camera.status.ok} />
              {proctoring.basic && <p className="ex-note">Basic camera check on this device.</p>}
              {proctoring.unavailable.length > 0 && <p className="ex-note">Not checked on this device: {proctoring.unavailable.join(', ')}.</p>}
            </div>
          )}
          {watched && (
            <div>
              <h3>Warnings: {limits.violations} of {maxViolations}</h3>
              <div className="ex-meter" aria-hidden="true">{Array.from({ length: maxViolations }, (_, i) => <i key={i} className={i < limits.violations ? 'on' : ''} />)}</div>
            </div>
          )}
          <div>
            <h3>Progress</h3>
            <p className="ex-note">{answered} of {total} have an answer</p>
            <div className="ex-track" aria-hidden="true"><i style={{ width: `${(answered / total) * 100}%` }} /></div>
          </div>
        </aside>
      </div>

      {warning && !covered && (
        <Sheet title="You left the exam" center onClose={() => setWarning(false)}>
          <div className="ex-warn">
            <span className="clay" aria-hidden="true"><TriangleAlert /></span>
            <p><strong>Warning {limits.violations} of {maxViolations}.</strong> {limits.violations >= maxViolations - 1 ? 'The next one submits your paper.' : `Warning ${maxViolations} submits your paper.`}</p>
          </div>
          <button type="button" className="btn btn-primary clay" onClick={() => setWarning(false)}>Back to the quiz</button>
        </Sheet>
      )}
      {review && !warning && !covered && (
        <Sheet title="Submit your quiz?" center onClose={() => setReview(false)} busy={submitting}>
          {unanswered.length > 0
            ? <><p>{plural(unanswered.length, 'question has', 'questions have')} no answer</p>{numbers(unanswered)}</>
            : <p>Every question has an answer.</p>}
          {marked.length > 0 && <><p>{plural(marked.length, 'question is', 'questions are')} flagged for review</p>{numbers(marked)}</>}
          <p className="ex-note">Tap a number to go back to it. You cannot change anything after submitting.</p>
          <ErrorNote>{error}</ErrorNote>
          <div className="actions">
            <button type="button" className="btn btn-soft" onClick={() => setReview(false)} disabled={submitting}>Keep working</button>
            <button type="button" className="btn btn-primary clay" onClick={submit} disabled={submitting || locked}>
              {locked ? <Lock aria-hidden="true" /> : <Send aria-hidden="true" />}{submitting ? 'Submitting…' : locked ? unlockText : 'Submit quiz'}
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
