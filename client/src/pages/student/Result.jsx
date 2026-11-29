import { Award, CircleCheck, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { ErrorNote } from '../../components/ui.jsx';
import { LevelBar } from '../rewards/Stats.jsx';
import { Unlock } from '../rewards/Unlock.jsx';
import { duration, HOW_IT_ENDED, REPORT_LATER } from './format.js';
import { ReportButton } from './ReportButton.jsx';

const Stat = ({ label, children }) => (
  <div className="ex-stat neu-in">{label}<b>{children}</b></div>
);

export function Result() {
  const { attemptId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [rewards, setRewards] = useState(null);

  useEffect(() => {
    setData(null);
    api(`/attempts/${attemptId}`).then(setData).catch((err) => setError(err.message));
  }, [attemptId]);

  // Asked for once the result is in, so the XP and badges count this attempt.
  const done = Boolean(data?.result);
  useEffect(() => {
    // The score stands on its own: without this the screen just leaves the level out.
    if (done) api('/achievements').then(setRewards).catch(() => {});
  }, [done, attemptId]);

  if (data?.status === 'open') return <Navigate to={`/student/exam/${attemptId}`} replace />;
  const result = data?.result;

  if (!result) {
    return (
      <>
        <ErrorNote>{error}</ErrorNote>
        {error ? <Link className="btn btn-soft" to="/student/quizzes">Back to quizzes</Link> : <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading your result</span></div>}
      </>
    );
  }

  const early = result.reason === 'violations';
  return (
    <div className="ex-result-wrap">
      <header>
        <div className="eyebrow">{result.quiz.subject || 'Quiz'} · attempt {result.attemptNo}</div>
        <h1 className="page-title">{result.quiz.title}</h1>
      </header>
      <ErrorNote>{error}</ErrorNote>
      <article className="ex-result clay" aria-label="Result">
        <span className={`ex-how${early ? ' early' : ''}`}>
          {early ? <TriangleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
          {HOW_IT_ENDED[result.reason] ?? 'Submitted'}
        </span>
        <p className="ex-score"><span className="sr-only">Score </span>{result.score}<small> / {result.total}</small></p>
        <span className="ex-pct">{result.percent}%</span>
        <div className="ex-stats">
          <Stat label="Time taken">{duration(result.timeTakenSec)}</Stat>
          {result.watched ? <Stat label="Warnings">{result.violations} of 3</Stat> : <Stat label="Best score">{result.best} / {result.total}</Stat>}
          <Stat label="Points earned">+{result.xpEarned} XP</Stat>
          <Stat label="Attempts left">{result.attemptsLeft}</Stat>
        </div>
        {result.report === 'later' && <p className="ex-note">{REPORT_LATER}</p>}
        {rewards && (
          <div className="rw-stat neu-in rw-earned">
            <small>+{result.xpEarned} XP earned</small>
            <b>Level {rewards.level}</b>
            <LevelBar data={rewards} />
            <small>{rewards.xp.toLocaleString('en-IN')} XP. {(rewards.next - rewards.xp).toLocaleString('en-IN')} to level {rewards.level + 1}</small>
          </div>
        )}
        <div className="ex-actions">
          {rewards && <Link className="btn btn-soft btn-sm" to="/student/achievements"><Award aria-hidden="true" />See your achievements</Link>}
          <Link className="btn btn-soft btn-sm" to="/student/quizzes">All quizzes</Link>
          {result.canRetake && <Link className="btn btn-primary btn-sm clay" to={`/student/quizzes/${result.quiz.id}`}><RotateCcw aria-hidden="true" />Take again</Link>}
          {result.report === 'ready' && <ReportButton attemptId={result.id} title={result.quiz.title} className="btn btn-primary btn-sm clay" text="Download report" onError={setError} />}
        </div>
      </article>
      <Unlock badges={rewards?.badges} />
    </div>
  );
}
