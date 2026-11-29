// New quiz and Edit settings: five steps, a summary in plain words, save as draft at any point.
import { ArrowLeft, BookOpen, Check, Info, Lock, Plus, Send, Shuffle, SlidersHorizontal, Upload, VideoOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural } from '../../components/ui.jsx';
import { useSections } from '../classes/sections.js';
import { fromLocalInput, toLocalInput, TYPE_TEXT, when } from './format.js';
import { ProctorOptions } from './ProctorOptions.jsx';
import { StudentPicker } from './StudentPicker.jsx';

const STEPS = ['Basics', 'Who and when', 'Questions', 'Fairness', 'Proctoring'];
const QUICK = [15, 30, 45, 60, 90];
const MODE = {
  off: ['Off', 'No camera, and leaving the exam is not counted'],
  warnings: ['Warnings only', 'Students are warned. Nothing about their face is saved'],
  full: ['Full', 'Flags, a timeline and a few photos for your review'],
};

function formFrom(quiz, options) {
  return {
    subjectId: quiz?.subjectId ?? '',
    title: quiz?.title ?? '',
    durationMin: quiz?.durationMin ?? 30,
    minSubmitMin: quiz?.minSubmitMin ?? 0,
    visibility: quiz?.visibility ?? 'all',
    targetYear: quiz?.targetYear ?? '',
    sectionIds: quiz?.sectionIds ?? [],
    studentIds: quiz?.students?.map((s) => s.id) ?? [],
    maxAttempts: quiz?.maxAttempts ?? 1,
    opens: toLocalInput(quiz?.opensAt),
    closes: toLocalInput(quiz?.closesAt),
    questionTypes: quiz?.questionTypes ?? [options?.questionTypes[0] ?? 'mcq'],
    questionsPerStudent: quiz?.questionsPerStudent ?? '',
    shuffleQuestions: quiz?.shuffleQuestions ?? true,
    shuffleOptions: quiz?.shuffleOptions ?? false,
    allowReport: quiz?.allowReport ?? false,
    showLeaderboard: quiz?.showLeaderboard ?? false,
    proctored: quiz?.proctored ?? options?.proctorDefault ?? 'off',
    proctorCustom: quiz?.proctorCustom ?? null, // null follows the mode's defaults
  };
}

function Switch({ title, note, checked, onChange }) {
  return (
    <div className="toggle-row neu-in">
      <span><strong>{title}</strong><small>{note}</small></span>
      <button type="button" className="switch neu-in" role="switch" aria-checked={checked} aria-label={title} onClick={() => onChange(!checked)}><span className="knob clay" /></button>
    </div>
  );
}

function Choice({ name, checked, onChange, title, note }) {
  return (
    <label className={`choice neu${checked ? ' on' : ''}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span><strong>{title}</strong><small>{note}</small></span>
    </label>
  );
}

const sameIds = (a, b) => [...a].sort().join() === [...b].sort().join();

function summary(step, form, subjectName, questionCount, sectionNames) {
  const year = form.targetYear ? `year ${form.targetYear}${sectionNames.length ? ` (section ${sectionNames.join(', ')})` : ''} students` : 'all students';
  const who = form.visibility === 'selected' ? plural(form.studentIds.length, 'chosen student') : year;
  const until = form.closes ? `until ${when(fromLocalInput(form.closes))}` : 'until you close it';
  const from = form.opens ? `from ${when(fromLocalInput(form.opens))}` : 'from publishing';
  const lock = Number(form.minSubmitMin) ? `Submit unlocks after ${form.minSubmitMin} min.` : 'Students can submit at any time.';
  if (step === 0) return `A ${form.durationMin || '?'} minute ${subjectName || ''} quiz. ${lock}`;
  if (step === 1) return `For ${who}, ${plural(Number(form.maxAttempts), 'attempt')} each, open ${from} ${until}.`;
  if (step === 2) return `${plural(questionCount, 'question')} so far. A quiz needs at least one before it can be published.`;
  if (step === 3) {
    const each = form.questionsPerStudent ? `a random ${form.questionsPerStudent} of the questions` : 'every question';
    return `Each student answers ${each}${form.shuffleQuestions ? ' in a shuffled order' : ' in the same order'}. Reports are ${form.allowReport ? 'downloadable' : 'hidden'}; the quiz leaderboard is ${form.showLeaderboard ? 'shown after closing' : 'hidden'}.`;
  }
  return `${form.durationMin} minutes, ${who}, ${plural(Number(form.maxAttempts), 'attempt')}, ${MODE[form.proctored][0].toLowerCase()} proctoring. ${form.closes ? `Closes ${when(fromLocalInput(form.closes))}.` : 'Stays open until you close it.'}`;
}

export function QuizWizard({ quiz, onClose, onDone, onQuestions }) {
  const [options, setOptions] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [saved, setSaved] = useState(quiz ?? null); // the quiz on the server, once there is one
  const [form, setForm] = useState(() => formFrom(quiz));
  const [step, setStep] = useState(0);
  const [newSubject, setNewSubject] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [tuning, setTuning] = useState(false);
  const sections = useSections();
  const yearSections = sections.filter((section) => section.year === Number(form.targetYear));
  const picked = yearSections.filter((section) => form.sectionIds.includes(section.id));
  // Limited earlier to sections that have since moved to another year.
  const strayed = sections.length > 0 && saved?.bySection && !picked.length && String(saved.targetYear) === String(form.targetYear)
    && sameIds(form.sectionIds, saved.sectionIds);

  useEffect(() => {
    Promise.all([api('/quizzes/options'), api('/subjects')])
      .then(([opts, subs]) => {
        setOptions(opts);
        setSubjects(subs.items);
        if (!quiz) setForm((now) => ({ ...now, questionTypes: [opts.questionTypes[0]], proctored: opts.proctorDefault }));
      })
      .catch((err) => setError(err.message));
  }, [quiz]);

  const set = (key, value) => {
    setForm((now) => ({ ...now, [key]: value }));
    setDirty(true);
    setError('');
  };

  const published = saved && saved.status !== 'draft';
  const subjectName = subjects.find((s) => String(s.id) === String(form.subjectId))?.name;
  const questionCount = saved?.questionCount ?? 0;

  const payload = () => {
    const body = {
      subjectId: form.subjectId, title: form.title, durationMin: Number(form.durationMin), minSubmitMin: Number(form.minSubmitMin || 0),
      visibility: form.visibility, targetYear: form.visibility === 'all' ? form.targetYear || null : null,
      maxAttempts: Number(form.maxAttempts), questionTypes: form.questionTypes,
      questionsPerStudent: form.questionsPerStudent === '' ? null : Number(form.questionsPerStudent),
      shuffleQuestions: form.shuffleQuestions, shuffleOptions: form.shuffleOptions, allowReport: form.allowReport,
      showLeaderboard: form.showLeaderboard, proctored: form.proctored,
    };
    // Sent only when changed, so a quiz nobody tuned keeps following the defaults.
    if (JSON.stringify(form.proctorCustom) !== JSON.stringify(saved?.proctorCustom ?? null)) body.proctorCustom = form.proctorCustom;
    if (form.visibility === 'selected') body.studentIds = form.studentIds;
    // Sent only when changed, like the dates.
    else if (!sameIds(form.sectionIds, saved?.sectionIds ?? [])) body.sectionIds = form.sectionIds;
    // Dates are sent only when changed, so saved seconds are not lost.
    if (!saved || form.opens !== toLocalInput(saved.opensAt)) body.opensAt = fromLocalInput(form.opens);
    if (!saved || form.closes !== toLocalInput(saved.closesAt)) body.closesAt = fromLocalInput(form.closes);
    if (saved && form.proctored === saved.proctored) delete body.proctored;
    return body;
  };

  const basicsProblem = () => {
    if (!form.subjectId) return 'Choose a subject';
    if (form.title.trim().length < 3) return 'Give a title of at least 3 characters';
    return '';
  };

  /** Creates or updates the quiz. Returns it, or null after showing why not. */
  const save = async () => {
    const problem = basicsProblem();
    if (problem) {
      setStep(0);
      setError(problem);
      return null;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api(saved ? `/quizzes/${saved.id}` : '/quizzes', { method: saved ? 'PATCH' : 'POST', body: payload() });
      setSaved(result);
      setForm(formFrom(result, options));
      setDirty(false);
      setBusy(false);
      return result;
    } catch (err) {
      setError(err.message);
      setBusy(false);
      return null;
    }
  };

  const saveAndClose = async () => {
    const result = await save();
    if (result) onDone(published ? 'Saved' : 'Saved as a draft');
  };

  const publish = async () => {
    const result = await save();
    if (!result) return;
    setBusy(true);
    try {
      await api(`/quizzes/${result.id}/publish`, { method: 'POST' });
      onDone(`Published ${result.title}`);
    } catch (err) {
      setError(`Saved as a draft. ${err.message}`);
      setBusy(false);
    }
  };

  const toQuestions = async (how) => {
    const result = await save();
    if (result) onQuestions(result.id, how);
  };

  const addSubject = async () => {
    try {
      const subject = await api('/subjects', { method: 'POST', body: { name: newSubject } });
      setSubjects((now) => [...now, subject].sort((a, b) => a.name.localeCompare(b.name)));
      set('subjectId', subject.id);
      setNewSubject(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const next = () => {
    if (step === 0 && basicsProblem()) return setError(basicsProblem());
    setError('');
    return setStep(step + 1);
  };

  const close = () => {
    if (dirty && !window.confirm('Close without saving your changes?')) return;
    onClose();
  };

  // Each mode has its own defaults, so changing mode starts from those.
  const chooseMode = (mode) => {
    if (mode === form.proctored) return;
    set('proctored', mode);
    set('proctorCustom', null);
  };

  const toggleType = (type) => {
    const has = form.questionTypes.includes(type);
    if (has && form.questionTypes.length === 1) return;
    set('questionTypes', has ? form.questionTypes.filter((t) => t !== type) : [...form.questionTypes, type]);
  };

  return (
    <Sheet title={quiz ? 'Edit quiz' : 'New quiz'} onClose={close} busy={busy}>
      <ol className="wsteps">
        {STEPS.map((label, i) => (
          <li key={label} className={i <= step ? 'on' : ''}>
            <button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => (i > 0 && basicsProblem() ? setError(basicsProblem()) : setStep(i))}>{i + 1}. {label}</button>
          </li>
        ))}
      </ol>

      <div className="form">
        {step === 0 && (
          <>
            <Field label="Subject" icon={BookOpen}>
              <select value={form.subjectId} onChange={(e) => set('subjectId', e.target.value)}>
                <option value="">Choose a subject</option>
                {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </Field>
            {newSubject === null ? (
              <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => setNewSubject('')}><Plus aria-hidden="true" />New subject</button>
            ) : (
              <div className="inline-add">
                <Field label="New subject name"><input value={newSubject} onChange={(e) => setNewSubject(e.target.value)} maxLength={120} autoFocus /></Field>
                <button type="button" className="btn btn-primary btn-sm clay" onClick={addSubject} disabled={!newSubject.trim()}>Add</button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setNewSubject(null)}>Cancel</button>
              </div>
            )}
            <Field label="Title"><input value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={200} placeholder="Unit 3 test: trees and heaps" /></Field>
            <span className="group-label">Time to finish</span>
            <div className="quick">
              {QUICK.map((minutes) => (
                <button key={minutes} type="button" className="pick" aria-pressed={Number(form.durationMin) === minutes} onClick={() => set('durationMin', minutes)}>{minutes} min</button>
              ))}
            </div>
            <Field label="Minutes (1 to 240)"><input type="number" inputMode="numeric" min="1" max="240" value={form.durationMin} onChange={(e) => set('durationMin', e.target.value)} /></Field>
            <Field label="Submit button locked for the first (minutes)" icon={Lock}><input type="number" inputMode="numeric" min="0" max="239" value={form.minSubmitMin} onChange={(e) => set('minSubmitMin', e.target.value)} /></Field>
          </>
        )}

        {step === 1 && (
          <>
            <span className="group-label">Who takes it</span>
            <Choice name="who" checked={form.visibility === 'all'} onChange={() => set('visibility', 'all')} title="All students" note="Everyone, or only one year" />
            {form.visibility === 'all' && (
              <Field label="Year">
                <select value={form.targetYear} onChange={(e) => { set('targetYear', e.target.value); set('sectionIds', []); }}>
                  <option value="">Every year</option>
                  {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n} only</option>)}
                </select>
              </Field>
            )}
            {form.visibility === 'all' && yearSections.length > 0 && (
              <>
                <span className="group-label" id="quiz-sections">Sections (none picked means the whole year)</span>
                <div className="quick" role="group" aria-labelledby="quiz-sections">
                  {yearSections.map((section) => {
                    const on = form.sectionIds.includes(section.id);
                    return (
                      <button key={section.id} type="button" className="pick" aria-pressed={on}
                        onClick={() => set('sectionIds', yearSections.filter((s) => (s.id === section.id ? !on : form.sectionIds.includes(s.id))).map((s) => s.id))}>
                        {on && <Check aria-hidden="true" />}Section {section.name}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {form.visibility === 'all' && strayed && <p className="eyebrow">The sections this was limited to have moved to another year, so nobody gets it now.</p>}
            <Choice name="who" checked={form.visibility === 'selected'} onChange={() => set('visibility', 'selected')} title="Chosen students" note="Pick from the list or upload roll numbers" />
            {form.visibility === 'selected' && <StudentPicker chosen={form.studentIds} onChange={(ids) => set('studentIds', ids)} />}
            <span className="group-label">Attempts per student</span>
            <div className="quick stepper">
              <button type="button" className="pick" aria-label="Fewer attempts" onClick={() => set('maxAttempts', Math.max(1, form.maxAttempts - 1))} disabled={form.maxAttempts <= 1}>−</button>
              <strong aria-live="polite">{form.maxAttempts}</strong>
              <button type="button" className="pick" aria-label="More attempts" onClick={() => set('maxAttempts', Math.min(10, form.maxAttempts + 1))} disabled={form.maxAttempts >= 10}>+</button>
              <small className="muted">Best score counts</small>
            </div>
            <Field label="Opens (optional, otherwise as soon as published)"><input type="datetime-local" value={form.opens} onChange={(e) => set('opens', e.target.value)} disabled={saved?.status === 'closed'} /></Field>
            <Field label="Last date and time (optional)"><input type="datetime-local" value={form.closes} onChange={(e) => set('closes', e.target.value)} disabled={saved?.status === 'closed'} /></Field>
            {saved?.status === 'closed' && <p className="eyebrow">This quiz is closed. Use Reopen to set a new last date.</p>}
          </>
        )}

        {step === 2 && (
          <>
            <span className="group-label">Question types</span>
            <div className="quick">
              {(options?.questionTypes ?? []).map((type) => (
                <button key={type} type="button" className="pick" aria-pressed={form.questionTypes.includes(type)} onClick={() => toggleType(type)}>
                  {form.questionTypes.includes(type) && <Check aria-hidden="true" />}{TYPE_TEXT[type]}
                </button>
              ))}
            </div>
            <div className="drop">
              <span className="eyebrow">Add questions now or after saving</span>
              <div className="quick">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => toQuestions('add')} disabled={busy}><Plus aria-hidden="true" />Add by hand</button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => toQuestions('upload')} disabled={busy}><Upload aria-hidden="true" />Upload a file</button>
              </div>
              <span className="eyebrow">This saves the quiz first, then opens its questions</span>
            </div>
            <p className="eyebrow">{plural(questionCount, 'question')} added</p>
          </>
        )}

        {step === 3 && (
          <>
            <Field label="Questions each student gets (empty means all)" icon={Shuffle}>
              <input type="number" inputMode="numeric" min="1" max="500" value={form.questionsPerStudent} onChange={(e) => set('questionsPerStudent', e.target.value)} placeholder="All" disabled={saved?.locked} />
            </Field>
            <Switch title="Shuffle question order" note="Each student gets a different order" checked={form.shuffleQuestions} onChange={(v) => set('shuffleQuestions', v)} />
            <Switch title="Shuffle options" note="A, B, C, D move around" checked={form.shuffleOptions} onChange={(v) => set('shuffleOptions', v)} />
            <Switch title="Students may download their report" note="Their score and mistakes" checked={form.allowReport} onChange={(v) => set('allowReport', v)} />
            <Switch title="Show the quiz leaderboard" note="Only after the quiz closes" checked={form.showLeaderboard} onChange={(v) => set('showLeaderboard', v)} />
          </>
        )}

        {step === 4 && (
          <>
            {options?.camera === false && (
              <p className="rw-note"><VideoOff aria-hidden="true" /><span>Camera proctoring is switched off in Settings. This quiz will not use the camera until you switch it on.</span></p>
            )}
            {(options?.proctorModes ?? []).map((mode) => (
              <Choice key={mode} name="proctor" checked={form.proctored === mode} onChange={() => chooseMode(mode)} title={MODE[mode][0]} note={MODE[mode][1]} />
            ))}
            {form.proctored !== 'off' && options?.allowCustom === false && (
              <p className="ex-note">What it checks is set in Settings, the same for every quiz.</p>
            )}
            {form.proctored !== 'off' && options && options.allowCustom !== false && (
              <>
                <button type="button" className="btn btn-soft btn-sm self-start" aria-expanded={tuning} onClick={() => setTuning(!tuning)}>
                  <SlidersHorizontal aria-hidden="true" />Change what it checks
                </button>
                {tuning && (
                  <ProctorOptions
                    value={form.proctorCustom ?? options.proctorDefaults[form.proctored]}
                    full={form.proctored === 'full'}
                    onChange={(next) => set('proctorCustom', next)}
                    onReset={() => set('proctorCustom', null)}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>

      <p className="plain" aria-live="polite"><strong><Info aria-hidden="true" />In plain words</strong>{summary(step, form, subjectName, questionCount, picked.map((section) => section.name))}</p>
      <ErrorNote>{error}</ErrorNote>

      <div className="sheet-foot wizard-foot">
        {step > 0 && <button type="button" className="btn btn-soft" onClick={() => setStep(step - 1)} disabled={busy}><ArrowLeft aria-hidden="true" />Back</button>}
        <span className="spacer" />
        <button type="button" className="btn btn-soft" onClick={saveAndClose} disabled={busy}>{published ? 'Save changes' : 'Save draft'}</button>
        {step < STEPS.length - 1 && <button type="button" className="btn btn-primary clay" onClick={next} disabled={busy}>Next</button>}
        {step === STEPS.length - 1 && !published && <button type="button" className="btn btn-primary clay" onClick={publish} disabled={busy}><Send aria-hidden="true" />Publish</button>}
      </div>
    </Sheet>
  );
}
