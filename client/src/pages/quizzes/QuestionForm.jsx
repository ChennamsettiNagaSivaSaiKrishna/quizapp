// Add or edit one question. When students have started, only the wording is editable.
import { Lock, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { TYPE_TEXT } from './format.js';

const LETTERS = 'ABCDEF';

const blank = (kind) => ({ kind, body: '', options: ['', '', '', ''], answerIdx: null, accepted: [''], matchCase: false, explanation: '' });
const fromQuestion = (q) => ({
  ...blank(q.kind), ...q, options: q.kind === 'mcq' ? q.options : ['', '', '', ''],
  accepted: q.accepted ?? [''], explanation: q.explanation ?? '', matchCase: Boolean(q.matchCase),
});

export function QuestionForm({ quiz, question, locked, onClose, onSaved }) {
  const types = quiz.questionTypes;
  const [form, setForm] = useState(() => (question ? fromQuestion(question) : blank(types[0])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(0);
  const set = (patch) => {
    setForm((now) => ({ ...now, ...patch }));
    setError('');
  };
  const setOption = (i, value) => set({ options: form.options.map((o, k) => (k === i ? value : o)) });
  const removeOption = (i) => set({
    options: form.options.filter((_, k) => k !== i),
    answerIdx: form.answerIdx === i ? null : form.answerIdx > i ? form.answerIdx - 1 : form.answerIdx,
  });

  const body = () => {
    const base = { kind: form.kind, body: form.body, explanation: form.explanation };
    if (form.kind === 'typed') return { ...base, accepted: form.accepted.filter((a) => a.trim()), matchCase: form.matchCase };
    return { ...base, options: form.kind === 'mcq' ? form.options : undefined, answerIdx: form.answerIdx };
  };

  const save = async (another) => {
    setBusy(true);
    setError('');
    try {
      const saved = await api(question ? `/quizzes/${quiz.id}/questions/${question.id}` : `/quizzes/${quiz.id}/questions`, { method: question ? 'PATCH' : 'POST', body: body() });
      onSaved(saved, another);
      if (another) {
        setForm(blank(form.kind));
        setAdded((n) => n + 1);
        setBusy(false);
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Sheet title={question ? `Edit question ${question.position}` : 'Add question'} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(false); }} noValidate>
        {locked && <p className="alert info"><Lock aria-hidden="true" />Students have started. You can fix the wording. The correct answer cannot change.</p>}
        {added > 0 && <p className="alert info" role="status">Added {plural(added, 'question')}.</p>}
        {!locked && types.length > 1 && (
          <div className="quick" role="group" aria-label="Question type">
            {types.map((kind) => (
              <button key={kind} type="button" className="pick" aria-pressed={form.kind === kind} onClick={() => set({ kind, answerIdx: null })}>{TYPE_TEXT[kind]}</button>
            ))}
          </div>
        )}
        <label className="field">Question
          <textarea aria-label="Question" className="area neu-in" rows="3" maxLength={2000} value={form.body} onChange={(e) => set({ body: e.target.value })} />
        </label>

        {form.kind === 'mcq' && (
          <fieldset className="answers">
            <legend>Options. Mark the correct one</legend>
            {form.options.map((option, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div className="answer-row" key={i}>
                <input type="radio" name="correct" aria-label={`Option ${LETTERS[i]} is correct`} checked={form.answerIdx === i} onChange={() => set({ answerIdx: i })} disabled={locked} />
                <span className="input-wrap neu-in"><b>{LETTERS[i]}</b><input aria-label={`Option ${LETTERS[i]}`} value={option} maxLength={500} onChange={(e) => setOption(i, e.target.value)} /></span>
                {!locked && form.options.length > 2 && <button type="button" className="icon-btn" aria-label={`Remove option ${LETTERS[i]}`} onClick={() => removeOption(i)}><X /></button>}
              </div>
            ))}
            {!locked && form.options.length < 6 && (
              <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => set({ options: [...form.options, ''] })}><Plus aria-hidden="true" />Add option (up to 6)</button>
            )}
          </fieldset>
        )}

        {form.kind === 'tf' && (
          <fieldset className="answers">
            <legend>Correct answer</legend>
            <div className="quick">
              {['True', 'False'].map((label, i) => (
                <button key={label} type="button" className="pick big" aria-pressed={form.answerIdx === i} onClick={() => set({ answerIdx: i })} disabled={locked}>{label}</button>
              ))}
            </div>
          </fieldset>
        )}

        {form.kind === 'typed' && (
          <fieldset className="answers">
            <legend>Accepted answers (up to 20)</legend>
            {form.accepted.map((answer, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div className="answer-row typed" key={i}>
                <span className="input-wrap neu-in"><input aria-label={`Accepted answer ${i + 1}`} value={answer} maxLength={300} disabled={locked}
                  onChange={(e) => set({ accepted: form.accepted.map((a, k) => (k === i ? e.target.value : a)) })} /></span>
                {!locked && form.accepted.length > 1 && <button type="button" className="icon-btn" aria-label={`Remove accepted answer ${i + 1}`} onClick={() => set({ accepted: form.accepted.filter((_, k) => k !== i) })}><X /></button>}
              </div>
            ))}
            {!locked && form.accepted.length < 20 && (
              <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => set({ accepted: [...form.accepted, ''] })}><Plus aria-hidden="true" />Add answer</button>
            )}
            <p className="eyebrow">Capital letters, extra spaces and a final full stop are ignored. Numbers are compared by value.</p>
            <label className="check"><input type="checkbox" checked={form.matchCase} onChange={(e) => set({ matchCase: e.target.checked })} disabled={locked} />Match capital letters exactly</label>
          </fieldset>
        )}

        <label className="field">Explanation (optional)
          <textarea aria-label="Explanation (optional)" className="area neu-in" rows="2" maxLength={2000} value={form.explanation} onChange={(e) => set({ explanation: e.target.value })} />
        </label>
        <ErrorNote>{error}</ErrorNote>
        <div className="actions">
          <button type="button" className="btn btn-soft" onClick={onClose} disabled={busy}>{added ? 'Done' : 'Cancel'}</button>
          {!question && <button type="button" className="btn btn-soft" onClick={() => save(true)} disabled={busy}>Save and add next</button>}
          <button type="submit" className="btn btn-primary clay" disabled={busy}>{busy ? 'Saving…' : locked ? 'Save wording' : 'Save'}</button>
        </div>
      </form>
    </Sheet>
  );
}
