// One quiz, on the Quizzes page and (compact) on the Dashboard.
import { CircleHelp, Clock, Eye, List, Repeat, RotateCcw, Send, Settings2, ShieldOff, Square, Trash2, Undo2, Users, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { RowMenu } from '../../components/Menu.jsx';
import { plural } from '../../components/ui.jsx';
import { pressMain } from '../../lib/pressMain.js';
import { HeadCounts } from '../results/HeadCounts.jsx';
import { ResultsButton } from '../results/ResultsButton.jsx';
import { audienceText, PROCTOR_TEXT, STATUS_TEXT, whenLine } from './format.js';

const PROCTOR_ICON = { off: ShieldOff, warnings: Eye, full: Video };

/** `actions` comes from useQuizActions. */
export function QuizCard({ quiz, actions, compact = false }) {
  const deleted = Boolean(quiz.deletedAt);
  const published = !deleted && quiz.status !== 'draft';
  const Proctor = PROCTOR_ICON[quiz.proctored];
  const menu = deleted ? [] : [
    { text: 'Edit settings', icon: Settings2, onSelect: () => actions.edit(quiz) },
    published && { text: 'Attempts', icon: Repeat, onSelect: () => actions.open('attempts', quiz) },
    published && !quiz.locked && { text: 'Unpublish', icon: Undo2, onSelect: () => actions.open('unpublish', quiz) },
    { text: 'Delete', icon: Trash2, danger: true, onSelect: () => actions.open('delete', quiz) },
  ];

  return (
    <article className="quiz clay" data-tap onClick={deleted ? undefined : pressMain}>
      <div className="quiz-top">
        <span className={`badge st-${deleted ? 'closed' : quiz.status}`}><i />{deleted ? 'Deleted' : STATUS_TEXT[quiz.status]}</span>
        <span className="subject">{quiz.subject || 'No subject'}</span>
      </div>
      <h2>{deleted ? quiz.title : <Link className="tap-title" data-main to={`/faculty/quizzes/${quiz.id}`}>{quiz.title}</Link>}</h2>
      {!compact && (
        <ul className="facts-row">
          <li><Clock aria-hidden="true" />{quiz.durationMin} min</li>
          <li><CircleHelp aria-hidden="true" />{plural(quiz.questionCount, 'question')}</li>
          <li><Repeat aria-hidden="true" />{plural(quiz.maxAttempts, 'attempt')}</li>
          <li><Users aria-hidden="true" />{audienceText(quiz)}</li>
          <li><Proctor aria-hidden="true" />{PROCTOR_TEXT[quiz.proctored]}</li>
        </ul>
      )}
      {!deleted && <p className="when-line">{whenLine(quiz)}</p>}
      {!deleted && quiz.counts && <HeadCounts quiz={quiz} onOpen={(group) => actions.open('people', quiz, group)} />}
      <div className="quiz-actions">
        {deleted ? (
          <>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => actions.open('restore', quiz)}><RotateCcw aria-hidden="true" />Restore</button>
            <button type="button" className="btn btn-soft btn-sm danger" onClick={() => actions.open('purge', quiz)}><Trash2 aria-hidden="true" />Erase forever</button>
          </>
        ) : (
          <>
            {quiz.status === 'draft' && <button type="button" className="btn btn-primary btn-sm clay" onClick={() => actions.publish(quiz)}><Send aria-hidden="true" />Publish</button>}
            {(quiz.status === 'live' || quiz.status === 'upcoming') && <button type="button" className="btn btn-soft btn-sm" onClick={() => actions.open('close', quiz)}><Square aria-hidden="true" />Close quiz</button>}
            {quiz.status === 'closed' && <button type="button" className="btn btn-soft btn-sm" onClick={() => actions.open('reopen', quiz)}><RotateCcw aria-hidden="true" />Reopen</button>}
            {!compact && <Link className="btn btn-soft btn-sm" to={`/faculty/quizzes/${quiz.id}`}><List aria-hidden="true" />{quiz.locked ? 'View questions' : 'Manage questions'}</Link>}
            {quiz.counts && <ResultsButton quiz={quiz} onError={actions.setError} />}
            <span className="more"><RowMenu label={`More actions for ${quiz.title}`} items={menu} /></span>
          </>
        )}
      </div>
    </article>
  );
}
