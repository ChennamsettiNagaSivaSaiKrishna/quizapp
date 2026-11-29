// A team lead's part of the Coding page: assign from the faculty's list and see who is where.
// Screenshots are checked on their own tab (Review.jsx).
import { Send, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field } from '../../components/ui.jsx';
import { siteLine, StatusTag } from './parts.jsx';

function AssignToTeam({ team, onClose, onSaved }) {
  const [problemId, setProblemId] = useState('');
  const [chosen, setChosen] = useState(() => new Set());
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const everyone = chosen.size === team.members.length;
  const toggle = (id) => setChosen((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const save = async (event) => {
    event.preventDefault();
    if (!problemId) return setError('Choose a problem');
    if (!chosen.size) return setError('Choose who gets it');
    setBusy(true);
    setError('');
    try {
      onSaved(await api('/practice/team/assign', { method: 'POST', body: { problemId: Number(problemId), studentIds: [...chosen], due } }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title="Assign a problem" onClose={onClose} busy={busy}>
      <form className="form" onSubmit={save} noValidate>
        <Field label="Problem">
          <select value={problemId} onChange={(e) => setProblemId(e.target.value)}>
            <option value="">{team.bank.length ? 'Choose from your faculty’s list' : 'Your faculty has added none yet'}</option>
            {[...new Set(team.bank.map((p) => p.topic))].sort((a, b) => (a === null) - (b === null) || a.localeCompare(b)).map((topic) => {
              const options = team.bank.filter((p) => p.topic === topic).map((p) => <option key={p.id} value={p.id}>{p.title} ({siteLine(p)})</option>);
              return topic === null && team.bank.every((p) => p.topic === null) ? options : <optgroup key={topic ?? ''} label={topic ?? 'No topic'}>{options}</optgroup>;
            })}
          </select>
        </Field>
        <fieldset className="tm-pickers">
          <legend>To</legend>
          <label className="check"><input type="checkbox" checked={everyone} onChange={() => setChosen(new Set(everyone ? [] : team.members.map((m) => m.id)))} />Everyone in {team.name}</label>
          {team.members.map((m) => <label key={m.id} className="check"><input type="checkbox" checked={chosen.has(m.id)} onChange={() => toggle(m.id)} />{m.name}</label>)}
        </fieldset>
        <Field label="Due (optional)"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Send aria-hidden="true" />Assign</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}

export function TeamCoding({ team, onSaved, onError }) {
  const [assigning, setAssigning] = useState(false);

  const takeBack = async (problem, student) => {
    onError('');
    try {
      onSaved(await api('/practice/team/unassign', { method: 'POST', body: { problemId: problem.id, studentIds: [student.id] } }));
    } catch (err) {
      onError(err.message);
    }
  };

  return (
    <>
      <div className="cd-teamhead">
        <h2 className="rw-heading">{team.name} <span className="ex-note">you are the lead</span></h2>
        <button type="button" className="btn btn-primary btn-sm clay" onClick={() => setAssigning(true)}><UserPlus aria-hidden="true" />Assign to my team</button>
      </div>
      <section className="panel neu tm-panel" aria-labelledby="team-coding-heading">
        <h2 id="team-coding-heading">Who is where</h2>
        {!team.assigned.length && <p className="ex-note">No one in the team has a problem yet.</p>}
        {team.assigned.map((problem) => (
          <div key={problem.id} className="tm-line cd-who">
            <div>
              <strong>{problem.title}</strong>
              <small>{siteLine(problem)}</small>
              <ul>
                {problem.students.map((student) => (
                  <li key={student.id}>
                    <span>{student.name}</span>
                    <StatusTag status={student.status} />
                    {student.removable && (
                      <button type="button" className="icon-btn" onClick={() => takeBack(problem, student)} aria-label={`Take ${problem.title} back from ${student.name}`}><X /></button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </section>
      {assigning && <AssignToTeam team={team} onClose={() => setAssigning(false)} onSaved={(next) => { onSaved(next); setAssigning(false); }} />}
    </>
  );
}
