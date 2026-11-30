// Faculty: one student in full, opened from the leaderboard. The server sends this to faculty only.
import { Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural, useToast } from '../../components/ui.jsx';
import { Activity, Grants } from './Achievements.jsx';

const number = (value) => value.toLocaleString('en-IN');
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

/** Give or take XP, with the reason the student sees. Only shown while Custom XP is on. */
function GiveXp({ studentId, max, onDone }) {
  const toast = useToast();
  const [xp, setXp] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (sign) => {
    const amount = Number(xp);
    if (!Number.isInteger(amount) || amount < 1 || amount > max) return setError(`Choose from 1 to ${max} XP`);
    if (!reason.trim()) return setError('Give a reason; the student sees it');
    setBusy(true);
    setError('');
    try {
      onDone(await api(`/leaderboard/students/${studentId}/xp`, { method: 'POST', body: { xp: sign * amount, reason } }));
      toast(`${sign > 0 ? 'Gave' : 'Took'} ${amount} XP`);
      setXp('');
      setReason('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
    return undefined;
  };
  return (
    <div className="tm-box rw-give">
      <strong>Give or take XP</strong>
      <div className="rw-give-row">
        <Field label="XP"><input type="number" inputMode="numeric" min={1} max={max} value={xp} onChange={(e) => setXp(e.target.value)} /></Field>
        <Field label="Reason"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Helped the team debug" /></Field>
      </div>
      <div className="tm-actions">
        <button type="button" className="btn btn-primary btn-sm clay" disabled={busy} onClick={() => send(1)}><Plus aria-hidden="true" />Give</button>
        <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => send(-1)}><Minus aria-hidden="true" />Take</button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <small className="ex-note">Up to {max} XP at once. The student sees it with the reason.</small>
    </div>
  );
}

export function ProfileSheet({ studentId, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/leaderboard/students/${studentId}`).then(setData).catch((err) => setError(err.message));
  }, [studentId]);

  const given = data?.coding.topics.reduce((sum, t) => sum + t.given, 0) ?? 0;
  const waiting = data?.coding.topics.reduce((sum, t) => sum + t.waiting, 0) ?? 0;
  const sentBack = data?.coding.topics.reduce((sum, t) => sum + t.rejected, 0) ?? 0;
  const rank = data?.rank.section ? `#${data.rank.section} in section` : data?.rank.year ? `#${data.rank.year} in year` : 'not ranked yet';

  return (
    <Sheet title={data?.name ?? 'Student'} onClose={onClose} wide>
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && (
        <div className="rw-profile">
          <p className="ex-note">
            {[data.regId, data.section || (data.year ? `Year ${data.year}` : ''), data.team ? `Team ${data.team}` : '', `Level ${data.level}`, data.anonymous ? 'anonymous to students' : ''].filter(Boolean).join(' · ')}
          </p>
          <ul className="rw-facts">
            <li><strong>{number(data.xp)}</strong><small>XP</small></li>
            <li><strong>{rank.split(' ')[0]}</strong><small>{rank.split(' ').slice(1).join(' ')}</small></li>
            <li><strong>{plural(data.streak.current, 'day')}</strong><small>streak now · best {data.streak.best}</small></li>
            <li><strong>{data.coding.solved}</strong><small>problems solved</small></li>
          </ul>
          <Activity activity={data.activity} />
          <section className="panel neu" aria-labelledby="pf-coding">
            <h2 id="pf-coding">Coding problems</h2>
            {given ? (
              <ul className="rw-topics">
                {data.coding.topics.map((t) => (
                  <li key={t.topic ?? ''}><span>{t.topic ?? 'No topic'}</span><small>{t.solved} of {t.given} solved</small></li>
                ))}
              </ul>
            ) : <p className="ex-note">No problems given yet.</p>}
            <p className="ex-note">
              {[data.coding.last ? `Last solved: ${data.coding.last.title}, ${day.format(new Date(data.coding.last.at))}` : '', waiting ? `${waiting} waiting` : '', sentBack ? `${sentBack} sent back` : ''].filter(Boolean).join(' · ')}
            </p>
          </section>
          <section className="panel neu" aria-labelledby="pf-quizzes">
            <h2 id="pf-quizzes">Quizzes</h2>
            <p className="ex-note">{data.quizzes.taken ? `${plural(data.quizzes.taken, 'quiz', 'quizzes')} taken · average ${data.quizzes.average}% · best ${data.quizzes.best}%` : 'No quizzes taken yet.'}</p>
          </section>
          <Grants grants={data.grants} title="XP given or taken by hand" />
          {data.customXp && (
            <GiveXp studentId={data.id} max={data.xpMax} onDone={(next) => { setData((now) => ({ ...now, ...next })); onChanged?.(); }} />
          )}
        </div>
      )}
    </Sheet>
  );
}
