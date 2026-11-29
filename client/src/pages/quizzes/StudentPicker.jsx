// Choose students for one quiz: search and tick, select all that match, or upload roll numbers.
import { Search, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { ErrorNote, plural, useDebounced } from '../../components/ui.jsx';
import { readRollNumbers } from '../people/sheetFile.js';

export function StudentPicker({ chosen, onChange }) {
  const [search, setSearch] = useState('');
  const [year, setYear] = useState('');
  const [result, setResult] = useState({ items: [], total: 0 });
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const input = useRef(null);
  const term = useDebounced(search.trim());
  const query = new URLSearchParams({ status: 'active', ...(term && { search: term }), ...(year && { year }) }).toString();
  const picked = new Set(chosen);

  useEffect(() => {
    let live = true;
    api(`/students?${query}&limit=50`).then((data) => live && setResult(data)).catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [query]);

  const toggle = (id) => onChange(picked.has(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const selectAll = async () => {
    try {
      const { ids } = await api(`/students/ids?${query}`);
      onChange([...new Set([...chosen, ...ids])]);
    } catch (err) {
      setError(err.message);
    }
  };
  const upload = async (file) => {
    if (!file) return;
    setError('');
    setNote('');
    try {
      const { students, unknown } = await api('/quizzes/resolve-students', { method: 'POST', body: { regIds: await readRollNumbers(file) } });
      onChange([...new Set([...chosen, ...students.map((s) => s.id)])]);
      const missing = unknown.length ? ` Not found: ${unknown.slice(0, 10).join(', ')}${unknown.length > 10 ? ` and ${unknown.length - 10} more` : ''}.` : '';
      setNote(`Added ${plural(students.length, 'student')} from the file.${missing}`);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="picker">
      <div className="picker-head">
        <strong>{plural(chosen.length, 'student')} chosen</strong>
        {chosen.length > 0 && <button type="button" className="btn btn-soft btn-sm" onClick={() => onChange([])}><X aria-hidden="true" />Clear</button>}
      </div>
      <div className="picker-tools">
        <span className="input-wrap neu-in">
          <Search aria-hidden="true" />
          <input type="search" aria-label="Search students" placeholder="Search name or ID" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} />
        </span>
        <span className="input-wrap neu-in">
          <select aria-label="Filter by year" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">All years</option>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n}</option>)}
          </select>
        </span>
      </div>
      <div className="picker-tools">
        <button type="button" className="btn btn-soft btn-sm" onClick={selectAll} disabled={!result.total}>Select all {result.total} shown by this filter</button>
        <button type="button" className="btn btn-soft btn-sm" onClick={() => input.current.click()}><Upload aria-hidden="true" />Upload roll numbers</button>
        <input ref={input} id="roll-file" type="file" accept=".xlsx,.xls,.csv,.txt" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
      </div>
      {note && <p className="alert info" role="status">{note}</p>}
      <ErrorNote>{error}</ErrorNote>
      <ul className="picker-list neu-in">
        {result.items.map((student) => (
          <li key={student.id}>
            <label>
              <input type="checkbox" checked={picked.has(student.id)} onChange={() => toggle(student.id)} />
              <span className="mono">{student.regId}</span>
              <span>{student.name}</span>
            </label>
          </li>
        ))}
        {!result.items.length && <li className="muted">No students match</li>}
      </ul>
      {result.total > result.items.length && <p className="eyebrow">Showing {result.items.length} of {result.total}. Search to find the rest.</p>}
    </div>
  );
}
