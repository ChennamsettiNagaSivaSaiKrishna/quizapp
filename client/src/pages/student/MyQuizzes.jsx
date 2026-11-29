import {
  CalendarDays, ChartNoAxesColumn, CircleCheck, CircleHelp, Clock, Eye, ListChecks, Lock, Play, Repeat, RotateCcw, Search, ShieldCheck, Timer, Trophy, Video,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { pressMain } from '../../lib/pressMain.js';
import { QuizRanking } from '../rewards/QuizRanking.jsx';
import { REPORT_LATER, timeLine } from './format.js';
import { ReportButton } from './ReportButton.jsx';

const CHIPS = [['todo', 'To do'], ['upcoming', 'Upcoming'], ['done', 'Done'], ['missed', 'Missed'], ['all', 'All']];
const EMPTY = {
  todo: ['Nothing to do right now', 'When your faculty opens a quiz for you, it shows here.'],
  upcoming: ['Nothing coming up', 'Quizzes with a later opening time show here.'],
  done: ['No quizzes finished yet', 'Quizzes you submit show here with your best score.'],
  missed: ['Nothing missed', 'Quizzes that closed before you took them show here.'],
  all: ['No quizzes yet', 'Quizzes your faculty opens for you are listed here.'],
};
const TAGS = { upcoming: ['st-upcoming', 'Upcoming'], done: ['st-closed', 'Done'], missed: ['st-draft', 'Missed'] };

function Card({ quiz, onError, onRanking }) {
  const live = quiz.group === 'todo';
  const tag = TAGS[quiz.group];
  const LineIcon = quiz.activeAttemptId ? Timer : quiz.group === 'done' ? CircleCheck : quiz.closesAt || quiz.group === 'upcoming' ? Clock : CalendarDays;
  const left = quiz.attemptsAllowed - quiz.attemptsUsed;
  // Tapping the card: resume, else start a first attempt, else see the result, else take it again.
  const result = quiz.lastAttemptId && !quiz.activeAttemptId;

  return (
    <article className="quiz clay" data-tap onClick={pressMain}>
      <div className="quiz-top">
        {live
          ? <span className="ex-sticker clay"><i />LIVE NOW</span>
          : <span className={`badge ${tag[0]}`}><i />{tag[1]}</span>}
        <span className="subject">{quiz.subject || 'No subject'}</span>
      </div>
      <h2>{quiz.title}</h2>
      <div className="ex-when"><LineIcon aria-hidden="true" />{timeLine(quiz)}</div>
      <ul className="facts-row">
        <li><Clock aria-hidden="true" />{quiz.durationMin} min</li>
        <li><CircleHelp aria-hidden="true" />{plural(quiz.marks, 'mark')}</li>
        <li><Repeat aria-hidden="true" />
          {quiz.group === 'done' || quiz.group === 'missed'
            ? `${quiz.attemptsUsed} of ${quiz.attemptsAllowed} used`
            : `Attempt ${Math.min(quiz.attemptsAllowed, quiz.attemptsUsed + (quiz.activeAttemptId ? 0 : 1))} of ${quiz.attemptsAllowed}`}
        </li>
        {live && quiz.minSubmitMin > 0 && <li><Lock aria-hidden="true" />Submit after {quiz.minSubmitMin} min</li>}
        {quiz.proctored === 'warnings' && <li><Eye aria-hidden="true" />Warnings on</li>}
        {quiz.proctored === 'full' && <li><Video aria-hidden="true" />Proctored</li>}
      </ul>
      {quiz.best && <div className="ex-best"><b>{quiz.best.score}/{quiz.best.total}</b>best score, {quiz.best.percent}%</div>}
      {quiz.group === 'done' && quiz.report === 'later' && <p className="ex-note">{REPORT_LATER}</p>}
      <div className="quiz-actions">
        {quiz.activeAttemptId && (
          <Link className="btn btn-primary btn-sm clay" data-main to={`/student/exam/${quiz.activeAttemptId}`}><Play aria-hidden="true" />Resume exam</Link>
        )}
        {quiz.canStart && quiz.attemptsUsed === 0 && (
          <Link className="btn btn-primary btn-sm clay" data-main to={`/student/quizzes/${quiz.id}`}>
            {quiz.proctored === 'off' ? <Play aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
            {quiz.proctored === 'off' ? 'Start quiz' : 'Begin proctored exam'}
          </Link>
        )}
        {quiz.canStart && quiz.attemptsUsed > 0 && (
          <Link className="btn btn-soft btn-sm" data-main={!result || undefined} to={`/student/quizzes/${quiz.id}`}><RotateCcw aria-hidden="true" />Take again ({left} left)</Link>
        )}
        {result && (
          <Link className="btn btn-soft btn-sm" data-main to={`/student/results/${quiz.lastAttemptId}`}><ChartNoAxesColumn aria-hidden="true" />View result</Link>
        )}
        {quiz.report === 'ready' && quiz.best && <ReportButton attemptId={quiz.best.attemptId} title={quiz.title} onError={onError} />}
        {quiz.ranking && (
          <button type="button" className="btn btn-soft btn-sm" onClick={() => onRanking(quiz)} aria-label={`Ranking for ${quiz.title}`}><Trophy aria-hidden="true" />Ranking</button>
        )}
      </div>
    </article>
  );
}

export function MyQuizzes() {
  const [data, setData] = useState(null);
  const [chip, setChip] = useState('todo');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [ranking, setRanking] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await api('/my-quizzes'));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
    // Times and open quizzes change while the page sits open.
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const term = search.trim().toLowerCase();
  const items = (data?.items ?? []).filter((quiz) =>
    (chip === 'all' || quiz.group === chip) && (!term || `${quiz.title} ${quiz.subject ?? ''}`.toLowerCase().includes(term)));

  return (
    <>
      <PageHeader eyebrow={data ? `${data.counts.todo} to do` : 'Your quizzes'} title="Quizzes" />
      <div className="toolbar">
        <span className="input-wrap neu-in search">
          <Search aria-hidden="true" />
          <input type="search" aria-label="Search by title or subject" placeholder="Search by title or subject" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={80} />
        </span>
      </div>
      <div className="chips-row" role="group" aria-label="Which quizzes">
        {CHIPS.map(([id, label]) => (
          <button key={id} type="button" className="fchip" aria-pressed={chip === id} onClick={() => setChip(id)}>
            {label}<b>{data?.counts[id] ?? 0}</b>
          </button>
        ))}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {data && !items.length && (
        <EmptyState icon={ListChecks} title={term ? 'Nothing matches' : EMPTY[chip][0]}>
          {term ? 'Try another title or subject.' : EMPTY[chip][1]}
        </EmptyState>
      )}
      <div className="qgrid">
        {items.map((quiz) => <Card key={quiz.id} quiz={quiz} onError={setError} onRanking={setRanking} />)}
      </div>
      {ranking && <QuizRanking quiz={ranking} onClose={() => setRanking(null)} />}
    </>
  );
}
