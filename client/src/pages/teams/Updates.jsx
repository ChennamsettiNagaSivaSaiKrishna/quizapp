// The weekly update: what was done, what is next, and anything in the way.
import { OctagonAlert, Send } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { ErrorNote } from '../../components/ui.jsx';
import { shortDay } from './parts.jsx';

/** This week's update by the person signed in. Posting again replaces it. */
export function UpdateForm({ space, onSaved }) {
  const mine = space.updates.find((item) => item.mine && item.thisWeek);
  const [form, setForm] = useState({ done: mine?.done ?? '', next: mine?.next ?? '', blocked: mine?.blocked ?? '' });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => {
    setSaved(false);
    setForm((now) => ({ ...now, [key]: e.target.value }));
  };

  const post = async (event) => {
    event.preventDefault();
    if (!form.done.trim() || !form.next.trim()) return setError('Say what you did and what is next');
    setBusy(true);
    setError('');
    try {
      onSaved(await api(`/workspace/${space.team.id}/update`, { method: 'PUT', body: form }));
      setSaved(true);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
    return undefined;
  };

  return (
    <section className="panel neu" aria-labelledby="update-heading">
      <h2 id="update-heading">This week’s update</h2>
      <form className="form" onSubmit={post} noValidate>
        <label className="field">Done<textarea className="area neu-in" value={form.done} onChange={set('done')} maxLength={1000} rows={2} /></label>
        <label className="field">Next<textarea className="area neu-in" value={form.next} onChange={set('next')} maxLength={1000} rows={2} /></label>
        <label className="field">Blocked by (optional)<textarea className="area neu-in" value={form.blocked} onChange={set('blocked')} maxLength={300} rows={1} /></label>
        <ErrorNote>{error}</ErrorNote>
        {saved && <p className="alert info" role="status">Posted. You can change it until the week ends.</p>}
        <button type="submit" className="btn btn-primary btn-sm clay self-start" disabled={busy}><Send aria-hidden="true" />{mine ? 'Update my post' : 'Post update'}</button>
      </form>
    </section>
  );
}

export function Updates({ space, onSaved }) {
  const weeks = [...new Set(space.updates.map((item) => item.week))];
  return (
    <div className="tm-two">
      <div className="tm-stack">
        {!weeks.length && <p className="ex-note">No updates yet.</p>}
        {weeks.map((week) => (
          <section key={week} className="panel clay tm-panel" aria-label={`Week of ${shortDay(week)}`}>
            <h2>{week === space.week ? 'This week' : `Week of ${shortDay(week)}`}</h2>
            {space.updates.filter((item) => item.week === week).map((item) => (
              <div key={item.id} className="tm-line">
                <div>
                  <strong>{item.name}{item.mine ? ' (you)' : ''}</strong>
                  <small className="tm-text">Done: {item.done}</small>
                  <small className="tm-text">Next: {item.next}</small>
                  {item.blocked && <small className="tm-blocked"><OctagonAlert aria-hidden="true" />Blocked by: {item.blocked}</small>}
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
      {space.you.role !== 'faculty' && <UpdateForm space={space} onSaved={onSaved} />}
    </div>
  );
}
