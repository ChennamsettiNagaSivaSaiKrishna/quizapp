// Faculty: every year, whether it is annual or in semesters, and its sections.
import { ArrowUp, ChevronRight, Plus, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useToast } from '../../components/ui.jsx';
import { MoveUp } from './MoveUp.jsx';
import { SectionForm } from './SectionForm.jsx';

function Term({ year, term, onChange }) {
  const first = (year - 1) * 2 + 1;
  return (
    <select className="cl-term" aria-label={`Year ${year} runs`} value={term ?? ''} onChange={(e) => onChange(year, e.target.value ? Number(e.target.value) : null)}>
      <option value="">Annual</option>
      <option value="1">Semester {first}</option>
      <option value="2">Semester {first + 1}</option>
    </select>
  );
}

export function ClassesPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [years, setYears] = useState(null);
  const [adding, setAdding] = useState(null); // { year } while the form is open
  const [moving, setMoving] = useState(null); // the year being moved up
  const [error, setError] = useState('');

  const load = useCallback(() => api('/classes').then((data) => setYears(data.years)).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const setTerm = async (year, term) => {
    setError('');
    try {
      const saved = await api(`/classes/years/${year}`, { method: 'PUT', body: { term } });
      setYears((now) => now.map((item) => (item.year === year ? { ...item, term: saved.term, semester: saved.semester } : item)));
      toast(saved.semester ? `Year ${year} is in semester ${saved.semester}` : `Year ${year} is annual`);
    } catch (err) {
      setError(err.message);
    }
  };

  const sections = years?.reduce((n, year) => n + year.sections.length, 0) ?? 0;
  const unplaced = years?.reduce((n, year) => n + year.unplaced, 0) ?? 0;

  return (
    <>
      <PageHeader
        eyebrow={years ? [plural(sections, 'section'), unplaced ? `${plural(unplaced, 'student')} without one` : ''].filter(Boolean).join(' · ') : 'Years and sections'}
        title="Classes"
        action={<button type="button" className="btn btn-primary clay" onClick={() => setAdding({})}><Plus aria-hidden="true" />Add section</button>}
      />
      <ErrorNote>{error}</ErrorNote>
      {!years && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {years?.map((item) => (
        <section key={item.year} className="panel neu cl-year" aria-labelledby={`year-${item.year}`}>
          <div className="cl-head">
            <h2 id={`year-${item.year}`}>Year {item.year}</h2>
            <Term year={item.year} term={item.term} onChange={setTerm} />
            <small>{plural(item.students, 'student')}</small>
            {(item.students > 0 || item.sections.length > 0) && (
              <div className="cl-actions">
                {item.students > 0 && <Link className="btn btn-soft btn-sm" to={`/faculty/leaderboard?year=${item.year}`}><Trophy aria-hidden="true" />Year ranking</Link>}
                {item.term === 1
                  ? <button type="button" className="btn btn-soft btn-sm" onClick={() => setTerm(item.year, 2)} aria-label={`Next semester for year ${item.year}`}><ChevronRight aria-hidden="true" />Next semester</button>
                  : <button type="button" className="btn btn-soft btn-sm" onClick={() => setMoving(item.year)} aria-label={`Move year ${item.year} up`}><ArrowUp aria-hidden="true" />Move up</button>}
              </div>
            )}
          </div>
          <ul className="cl-grid">
            {item.sections.map((section) => (
              <li key={section.id}>
                <Link className="cl-card" to={`/faculty/classes/${section.id}`}>
                  <strong>Section {section.name}</strong>
                  <small>{plural(section.students, 'student')} · {plural(section.teams, 'team')}</small>
                </Link>
              </li>
            ))}
            <li>
              <button type="button" className="cl-card cl-add" onClick={() => setAdding({ year: item.year })} aria-label={`Add a section to year ${item.year}`}>
                <Plus aria-hidden="true" />Add section
              </button>
            </li>
          </ul>
          {item.unplaced > 0 && (
            <p className="cl-note">
              {plural(item.unplaced, 'student')} in year {item.year} {item.unplaced === 1 ? 'has' : 'have'} no section yet.{' '}
              <Link to={`/faculty/students?year=${item.year}&section=none`}>See who</Link>
            </p>
          )}
        </section>
      ))}
      {moving && <MoveUp year={moving} onClose={() => setMoving(null)} onDone={(message) => { setMoving(null); toast(message); load(); }} />}
      {adding && (
        <SectionForm year={adding.year} onClose={() => setAdding(null)}
          onSaved={(section) => { toast(`Added Section ${section.name} to year ${section.year}`); navigate(`/faculty/classes/${section.id}`); }} />
      )}
    </>
  );
}
