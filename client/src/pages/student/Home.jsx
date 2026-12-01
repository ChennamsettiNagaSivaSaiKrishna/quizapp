// Where a student lands: level, streak and rank, what to do next, and recent scores.
import { ArrowRight, ListChecks } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { PageHeader } from '../../components/Page.jsx';
import { ErrorNote } from '../../components/ui.jsx';
import { Notice } from '../common.jsx';
import { OpenLabCard } from '../labs/StudentLab.jsx';
import { when } from '../quizzes/format.js';
import { Stats } from '../rewards/Stats.jsx';
import { Unlock } from '../rewards/Unlock.jsx';
import { timeLine } from './format.js';
import { pressMain } from '../../lib/pressMain.js';

const NEXT = 4;
const RECENT = 3;

// An open attempt first, then whatever closes soonest. Quizzes with no last date come after.
const urgency = (quiz) => (quiz.activeAttemptId ? 0 : quiz.closesAt ? new Date(quiz.closesAt).getTime() : Number.MAX_SAFE_INTEGER);

function NextLine({ quiz }) {
  return (
    <div className="rw-line" data-tap onClick={pressMain}>
      <div>
        <strong>{quiz.title}</strong>
        <small>{quiz.activeAttemptId ? timeLine(quiz) : `Live · ${quiz.durationMin} min · ${timeLine(quiz)}`}</small>
      </div>
      {quiz.activeAttemptId
        ? <Link className="btn btn-primary btn-sm clay" data-main to={`/student/exam/${quiz.activeAttemptId}`} aria-label={`Resume ${quiz.title}`}><ArrowRight aria-hidden="true" />Resume</Link>
        : <Link className="btn btn-soft btn-sm" data-main to={`/student/quizzes/${quiz.id}`} aria-label={`Begin ${quiz.title}`}>Begin</Link>}
    </div>
  );
}

export function Home() {
  const [quizzes, setQuizzes] = useState(null);
  const [rewards, setRewards] = useState(null);
  const [error, setError] = useState('');

  const loadQuizzes = useCallback(() => api('/my-quizzes').then((data) => setQuizzes(data.items)).catch((err) => setError(err.message)), []);

  useEffect(() => {
    loadQuizzes();
    api('/achievements').then(setRewards).catch((err) => setError(err.message));
    const timer = setInterval(() => document.visibilityState === 'visible' && loadQuizzes(), 30_000);
    return () => clearInterval(timer);
  }, [loadQuizzes]);

  const todo = (quizzes ?? []).filter((quiz) => quiz.group === 'todo' && (quiz.activeAttemptId || quiz.canStart)).sort((a, b) => urgency(a) - urgency(b));
  const recent = (quizzes ?? []).filter((quiz) => quiz.best).sort((a, b) => new Date(b.lastSubmittedAt) - new Date(a.lastSubmittedAt)).slice(0, RECENT);

  return (
    <>
      <PageHeader title="Home" />
      <Notice />
      <OpenLabCard />
      <ErrorNote>{error}</ErrorNote>
      {rewards && <Stats data={rewards} />}
      {quizzes && (
        <div className="rw-home">
          <section className="panel clay" aria-labelledby="next-heading">
            <h2 id="next-heading">Do next</h2>
            {todo.slice(0, NEXT).map((quiz) => <NextLine key={quiz.id} quiz={quiz} />)}
            {!todo.length && <p className="ex-note">Nothing to do right now. New quizzes show here.</p>}
            <Link className="btn btn-soft btn-sm self-start" to="/student/quizzes"><ListChecks aria-hidden="true" />All quizzes{todo.length > NEXT ? ` (${todo.length - NEXT} more to do)` : ''}</Link>
          </section>
          <section className="panel neu" aria-labelledby="recent-heading">
            <h2 id="recent-heading">Recent scores</h2>
            {recent.map((quiz) => (
              <div className="rw-line" key={quiz.id} data-tap onClick={pressMain}>
                <div><strong>{quiz.title}</strong><small>{when(quiz.lastSubmittedAt)}</small></div>
                <Link className="rw-score" data-main to={`/student/results/${quiz.best.attemptId}`} aria-label={`Result of ${quiz.title}: ${quiz.best.score} of ${quiz.best.total}`}>{quiz.best.score} / {quiz.best.total}</Link>
              </div>
            ))}
            {!recent.length && <p className="ex-note">Your best score for each quiz shows here.</p>}
          </section>
        </div>
      )}
      <Unlock badges={rewards?.badges} />
    </>
  );
}
