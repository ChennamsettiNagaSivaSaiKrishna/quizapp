// Put students in a section: tick them in a search, or bring a file of register numbers.
// Either way, anyone who would leave a team is said so before anything moves.
import { CircleAlert, Search, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { readRollNumbers } from '../people/sheetFile.js';

const note = (student) => {
  const where = student.section ? `in Section ${student.section}` : 'no section';
  return student.leavesTeam ? `${where}, will move and leave ${student.team.name}` : student.section ? `${where}, will move` : where;
};

export function AddStudents({ section, onClose, onDone }) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState(null);
  const [chosen, setChosen] = useState(() => new Map()); // id -> student
  const [list, setList] = useState(null); // { name, regIds, ready, skipped } once a file is read
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  const term = useDebounced(search.trim());
  const url = `/classes/sections/${section.id}`;

  useEffect(() => {
    let live = true;
    api(`${url}/candidates?${new URLSearchParams(term ? { search: term } : {})}`)
      .then((data) => live && setFound(data.items))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [url, term]);

  const toggle = (student) => setChosen((now) => {
    const next = new Map(now);
    if (next.has(student.id)) next.delete(student.id);
    else next.set(student.id, student);
    return next;
  });

  const open = async (file) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const regIds = await readRollNumbers(file);
      if (regIds.length > 500) throw new Error('Add at most 500 students at a time');
      const result = await api(`${url}/students`, { method: 'POST', body: { regIds, dryRun: true } });
      setList({ name: file.name, regIds, ...result });
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const count = list ? list.ready.length : chosen.size;

  const add = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api(`${url}/students`, { method: 'POST', body: list ? { regIds: list.regIds } : { studentIds: [...chosen.keys()] } });
      const left = result.leftTeams ? `. ${result.leftTeams} left their team` : '';
      onDone(`Added ${plural(result.added, 'student')}${left}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const leaving = (list ? list.ready : [...chosen.values()]).filter((student) => student.leavesTeam).length;

  return (
    <Sheet title={`Add to ${section.label}`} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={add}>
        {list ? (
          <>
            <p className="eyebrow">{list.name} · {plural(list.ready.length, 'student')} ready{list.skipped.length ? `, ${list.skipped.length} left out` : ''}</p>
            {list.ready.length > 0 && (
              <ul className="cl-pick neu-in">
                {list.ready.map((student) => <li key={student.id}><span><strong>{student.name}</strong><small>{student.regId} · {note(student)}</small></span></li>)}
              </ul>
            )}
            {list.skipped.length > 0 && (
              <ul className="cl-pick neu-in" aria-label="Left out">
                {list.skipped.map((row) => <li key={row.regId}><CircleAlert aria-hidden="true" /><span><strong className="mono">{row.regId}</strong><small>{row.reason}</small></span></li>)}
              </ul>
            )}
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setList(null)} disabled={busy}>Choose on screen instead</button>
          </>
        ) : (
          <>
            <span className="input-wrap neu-in cl-search">
              <Search aria-hidden="true" />
              <input type="search" aria-label="Search by name or ID" placeholder="Search by name or ID" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} />
            </span>
            <ul className="cl-pick neu-in">
              {found?.map((student) => (
                <li key={student.id}>
                  <label>
                    <input type="checkbox" checked={chosen.has(student.id)} onChange={() => toggle(student)} />
                    <span><strong>{student.name}</strong><small>{student.regId} · {note(student)}</small></span>
                  </label>
                </li>
              ))}
              {found && !found.length && <li className="muted">{term ? 'No students match' : 'Everyone in this year is already here'}</li>}
            </ul>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => input.current.click()} disabled={busy}><Upload aria-hidden="true" />Upload register numbers</button>
            <p className="eyebrow">An Excel or CSV file with an ID column. Students must already be in the class list.</p>
            <input ref={input} id="roll-file" type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { open(e.target.files[0]); e.target.value = ''; }} />
          </>
        )}
        {leaving > 0 && <p className="alert info" role="status"><CircleAlert aria-hidden="true" />{plural(leaving, 'student')} will leave their team.</p>}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy || !count}>{busy ? 'Working…' : `Add ${plural(count, 'student')}`}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
