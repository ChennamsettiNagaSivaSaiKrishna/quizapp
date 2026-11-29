// Faculty home: the quizzes open now with their head counts, and the last few that closed.
import { ListChecks, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote } from '../../components/ui.jsx';
import { Notice } from '../common.jsx';
import { when } from '../quizzes/format.js';
import { QuizCard } from '../quizzes/QuizCard.jsx';
import { useQuizActions } from '../quizzes/useQuizActions.jsx';
import { percent } from './format.js';
import { ResultsButton } from './ResultsButton.jsx';
import { pressMain } from '../../lib/pressMain.js';
import { Link } from 'react-router-dom';

export function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api('/quizzes/live'));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const { actions, element } = useQuizActions({ reload: load, setError });
  const live = (data?.live ?? []).map((quiz) => ({ ...quiz, takingNow: quiz.counts.taking }));
  const closed = data?.closed ?? [];

  return (
    <>
      <Notice />
      <PageHeader title="Dashboard" action={<button type="button" className="btn btn-primary clay" onClick={actions.create}><Plus aria-hidden="true" />New quiz</button>} />
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <p className="muted" role="status">Loading…</p>}

      {data && !live.length && (
        <EmptyState icon={ListChecks} title="No quiz is open now">
          When you publish a quiz, it shows here with who is taking it, who has submitted and who has not started.
        </EmptyState>
      )}
      {live.length > 0 && (
        <section className="dash-part" aria-labelledby="open-now">
          <h2 id="open-now">Open now</h2>
          <div className="qgrid">
            {live.map((quiz) => <QuizCard key={quiz.id} quiz={quiz} actions={actions} compact />)}
          </div>
        </section>
      )}
      {closed.length > 0 && (
        <section className="dash-part" aria-labelledby="closed-lately">
          <h2 id="closed-lately">Recently closed</h2>
          <ul className="fc-closed neu">
            {closed.map((quiz) => (
              <li key={quiz.id} data-tap onClick={pressMain}>
                <div className="grow">
                  <strong><Link className="tap-title" data-main to={`/faculty/quizzes/${quiz.id}`}>{quiz.title}</Link></strong>
                  <small>{[quiz.subject, quiz.closesAt ? `closed ${when(quiz.closesAt)}` : 'closed'].filter(Boolean).join(' · ')}</small>
                </div>
                <span className="num-col">{quiz.counts.submitted} of {quiz.counts.eligible}<small>submitted</small></span>
                <span className="num-col">{percent(quiz.average)}<small>average</small></span>
                <ResultsButton quiz={quiz} onError={setError} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {element}
    </>
  );
}
