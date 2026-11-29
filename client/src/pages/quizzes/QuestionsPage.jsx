import { ArrowDown, ArrowUp, Check, ChevronLeft, CircleHelp, Lock, Pencil, Plus, Send, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useToast } from '../../components/ui.jsx';
import { STATUS_TEXT, TYPE_TEXT, whenLine } from './format.js';
import { QuestionForm } from './QuestionForm.jsx';
import { QuestionUpload } from './QuestionUpload.jsx';

const LETTERS = 'ABCDEF';

function QuestionCard({ question, index, count, locked, onMove, onEdit, onDelete }) {
  const typed = question.kind === 'typed';
  const choices = typed ? question.accepted : question.options;
  return (
    <li className="question neu">
      <span className="num clay" aria-hidden="true">{index + 1}</span>
      <div className="q-main">
        <span className="kind">{TYPE_TEXT[question.kind]}{typed && question.matchCase ? ' · capital letters must match' : ''}</span>
        <p>{question.body}</p>
        <ul className="opts">
          {choices.map((choice, i) => {
            const right = typed || i === question.answerIdx;
            return (
              <li key={choice} className={`opt${right ? ' right' : ''}`}>
                {!typed && <b>{LETTERS[i]}</b>}
                <span>{choice}</span>
                {right && <><Check aria-hidden="true" /><span className="sr-only">(correct)</span></>}
              </li>
            );
          })}
        </ul>
        {question.explanation && <p className="expl">Explanation: {question.explanation}</p>}
      </div>
      <div className="side-actions">
        {!locked && <button type="button" className="icon-btn" aria-label={`Move question ${index + 1} up`} onClick={() => onMove(index, -1)} disabled={index === 0}><ArrowUp /></button>}
        {!locked && <button type="button" className="icon-btn" aria-label={`Move question ${index + 1} down`} onClick={() => onMove(index, 1)} disabled={index === count - 1}><ArrowDown /></button>}
        <button type="button" className="icon-btn" aria-label={`Edit question ${index + 1}`} onClick={() => onEdit(question)}><Pencil /></button>
        {!locked && <button type="button" className="icon-btn danger" aria-label={`Delete question ${index + 1}`} onClick={() => onDelete(question)}><Trash2 /></button>}
      </div>
    </li>
  );
}

function RemoveQuestion({ quizId, question, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    try {
      await api(`/quizzes/${quizId}/questions/${question.id}`, { method: 'DELETE' });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Sheet title={`Delete question ${question.position}?`} onClose={onClose} busy={busy} center>
      <p>{question.body}</p>
      <ErrorNote>{error}</ErrorNote>
      <SheetActions onCancel={onClose} busy={busy}>
        <button type="button" className="btn btn-danger clay" onClick={run} disabled={busy}>Delete question</button>
      </SheetActions>
    </Sheet>
  );
}

export function QuestionsPage() {
  const { id } = useParams();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [quiz, setQuiz] = useState(null);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // { type: 'form' | 'delete', question }
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      const [info, questions] = await Promise.all([api(`/quizzes/${id}`), api(`/quizzes/${id}/questions`)]);
      setQuiz(info);
      setList(questions);
      return questions.items;
    } catch (err) {
      setError(err.message);
      return [];
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Arriving from the wizard's "Add by hand" or "Upload a file".
  useEffect(() => {
    if (!quiz || (!params.get('add') && !params.get('upload'))) return;
    if (!list.locked) {
      if (params.get('add')) setDialog({ type: 'form' });
      else setUploading(true);
    }
    setParams({}, { replace: true });
  }, [quiz, list, params, setParams]);

  const move = async (index, by) => {
    const items = [...list.items];
    [items[index], items[index + by]] = [items[index + by], items[index]];
    setList({ ...list, items });
    try {
      await api(`/quizzes/${id}/questions/order`, { method: 'PUT', body: { ids: items.map((q) => q.id) } });
    } catch (err) {
      setError(err.message);
    }
    load();
  };

  const publish = async () => {
    setError('');
    try {
      await api(`/quizzes/${id}/publish`, { method: 'POST' });
      toast('Published');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const editById = async (questionId) => {
    const items = await load();
    const question = items.find((q) => q.id === questionId);
    if (question) setDialog({ type: 'form', question });
  };

  const back = <Link className="back" to="/faculty/quizzes"><ChevronLeft aria-hidden="true" />Quizzes</Link>;

  if (!quiz || !list) {
    return (
      <>
        {back}
        <ErrorNote>{error}</ErrorNote>
      </>
    );
  }

  const items = list.items;
  const byType = ['mcq', 'tf', 'typed'].map((kind) => [kind, items.filter((q) => q.kind === kind).length]).filter(([, n]) => n);
  const addButton = <button type="button" className="btn btn-primary clay" onClick={() => setDialog({ type: 'form' })}><Plus aria-hidden="true" />Add question</button>;

  return (
    <>
      {back}
      <PageHeader
        eyebrow={quiz.title}
        title="Questions"
        action={!list.locked && (
          <div className="row-actions">
            <button type="button" className="btn btn-soft" onClick={() => setUploading(true)}><Upload aria-hidden="true" />Upload</button>
            {addButton}
          </div>
        )}
      />
      <div className="q-meta">
        <span className={`badge st-${quiz.status}`}><i />{STATUS_TEXT[quiz.status]}</span>
        <span className="eyebrow">{whenLine(quiz)}</span>
        <span className="eyebrow">{plural(items.length, 'question')}{byType.length > 0 && ` · ${byType.map(([kind, n]) => `${n} ${TYPE_TEXT[kind].toLowerCase()}`).join(', ')}`}</span>
        {quiz.status === 'draft' && items.length > 0 && <button type="button" className="btn btn-soft btn-sm" onClick={publish}><Send aria-hidden="true" />Publish quiz</button>}
      </div>
      {list.locked && <p className="alert info"><Lock aria-hidden="true" />Students have started this quiz. You can fix wording, but questions cannot be added, removed or reordered, and answers cannot change.</p>}
      <ErrorNote>{error}</ErrorNote>

      {!items.length && (
        <EmptyState icon={CircleHelp} title="No questions yet" action={!list.locked && addButton}>Add them one at a time, or upload a file made from the template.</EmptyState>
      )}
      <ol className="questions">
        {items.map((question, index) => (
          <QuestionCard key={question.id} question={question} index={index} count={items.length} locked={list.locked} onMove={move}
            onEdit={(q) => setDialog({ type: 'form', question: q })} onDelete={(q) => setDialog({ type: 'delete', question: q })} />
        ))}
      </ol>

      {uploading && <QuestionUpload quiz={quiz} onClose={() => { setUploading(false); load(); }} onAdded={load} onEdit={editById} />}
      {dialog?.type === 'form' && (
        <QuestionForm
          quiz={quiz}
          question={dialog.question}
          locked={list.locked}
          onClose={() => setDialog(null)}
          onSaved={(saved, another) => {
            if (!another) {
              setDialog(null);
              toast(dialog.question ? 'Saved' : 'Question added');
            }
            load();
          }}
        />
      )}
      {dialog?.type === 'delete' && (
        <RemoveQuestion quizId={id} question={dialog.question} onClose={() => setDialog(null)} onDone={() => { setDialog(null); toast('Question deleted'); load(); }} />
      )}
    </>
  );
}
