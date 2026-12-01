// Faculty, on the projector: who is doing the lab, ranked by problems sent (never marks). It keeps up
// while the lab is open, then stays on the final podium.
import { ArrowLeft, Maximize } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { UserAvatar } from '../../avatar/Avatar.jsx';
import { ErrorNote } from '../../components/ui.jsx';
import { clock, useNow } from './parts.jsx';

const EVERY_MS = 4000;
const PODIUM = [1, 0, 2]; // second, first, third from the left
const COLOURS = ['#ffc93d', '#7ee0b5', '#ff8fb1', '#9fb3ff', '#f39a5b'];

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    left: `${(i * 37) % 100}%`, delay: `${(i % 9) * 0.4}s`, duration: `${3 + (i % 5) * 0.6}s`, background: COLOURS[i % COLOURS.length],
  })), []);
  return <div className="lb-confetti" aria-hidden="true">{bits.map((style, i) => <span key={i} style={style} />)}</div>;
}

export function Board() {
  const { id } = useParams();
  const [board, setBoard] = useState(null);
  const [readAt, setReadAt] = useState(0);
  const [error, setError] = useState('');
  const load = useCallback(() => api(`/labs/${id}/board`).then((data) => { setBoard(data); setReadAt(Date.now()); setError(''); }).catch((err) => setError(err.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);
  // Only while the lab is open; after it closes the board stays as it ended.
  useEffect(() => {
    if (board?.state === 'closed') return undefined;
    const timer = setInterval(load, EVERY_MS);
    return () => clearInterval(timer);
  }, [board?.state, load]);
  const now = useNow(board?.now, readAt);

  if (!board) return <main className="lb-board"><ErrorNote>{error}</ErrorNote></main>;
  const left = new Date(board.closesAt).getTime() - now;
  const closed = board.state === 'closed' || (board.state === 'open' && left <= 0);
  const done = board.students.filter((s) => s.sent >= board.problems).length;
  const started = board.students.filter((s) => s.sent > 0).length;
  const top = board.students.slice(0, 3).filter((s) => s.sent > 0);
  const fullScreen = () => document.documentElement.requestFullscreen?.().catch(() => {});

  return (
    <main className="lb-board">
      {closed && <Confetti />}
      <header className="lb-board-top">
        <Link to={`/faculty/labs/${board.id}`} className="lb-board-back" aria-label="Back to the lab"><ArrowLeft aria-hidden="true" /></Link>
        <div className="lb-board-title"><h1>{board.title}</h1><small>Year {board.year} · {board.problems} problems</small></div>
        <div className="lb-clock" role="timer" aria-live="off">
          {board.state === 'upcoming' ? <><b>Soon</b><span>not open yet</span></> : closed ? <><b>Done</b><span>lab closed</span></> : <><b>{clock(left)}</b><span>left</span></>}
        </div>
        <button type="button" className="lb-board-back" onClick={fullScreen} aria-label="Full screen"><Maximize aria-hidden="true" /></button>
      </header>

      <section className="lb-podium" aria-label="Top three">
        {PODIUM.map((place) => {
          const s = top[place];
          return (
            <div key={place} className={`lb-step p${place + 1}`}>
              {s ? <UserAvatar user={s} className="lb-face" /> : <span className="lb-face empty" />}
              <div className="lb-block">
                <span className="lb-medal">{place + 1}</span>
                <strong>{s?.name ?? '—'}</strong>
                {s && <small>{s.sent} of {board.problems}</small>}
              </div>
            </div>
          );
        })}
      </section>

      <aside className="lb-side">
        <div className="lb-box lb-sum">
          <div><b>{done}</b><span>finished</span></div>
          <div><b>{started - done}</b><span>working</span></div>
          <div><b>{board.students.length - started}</b><span>not started</span></div>
        </div>
        <div className="lb-box">
          <h2>Just now</h2>
          <ul className="lb-feed" aria-live="polite">
            {board.feed.slice(0, 4).map((f) => <li key={`${f.name}-${f.at}-${f.problem}`}><UserAvatar user={f} className="lb-mini" />{f.name} sent problem {f.problem}</li>)}
            {!board.feed.length && <li>Nothing yet. The first one to send shows here.</li>}
          </ul>
        </div>
        <div className="lb-box lb-everyone">
          <h2>Everyone</h2>
          <ul className="lb-tiles">
            {board.students.map((s) => (
              <li key={s.id} className={s.sent >= board.problems ? 'done' : s.sent ? '' : 'none'}>
                <span>{s.name.split(' ')[0]}</span>
                <i aria-label={`${s.sent} of ${board.problems}`}>{'●'.repeat(Math.min(s.sent, 12))}{'○'.repeat(Math.max(0, Math.min(board.problems, 12) - s.sent))}</i>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <footer className="lb-board-foot">
        <span>Ranked by problems sent, then by who sent first. Marks are not shown.</span>
        <span>{closed ? 'Final' : error ? 'Reconnecting…' : 'Live'}</span>
      </footer>
    </main>
  );
}
