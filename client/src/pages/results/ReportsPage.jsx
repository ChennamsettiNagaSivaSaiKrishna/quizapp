// Reports across several quizzes, narrowed by year and dates, with export.
import { ClipboardList, Download, GraduationCap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, Field, plural, useToast } from '../../components/ui.jsx';
import { percent } from './format.js';
import { downloadReport } from './reportFile.js';
import { sectionChoices, sectionLabel, useSections } from '../classes/sections.js';
import { formatItems } from './ResultsButton.jsx';

const TABS = [['quiz', 'By quiz'], ['student', 'By student'], ['hardest', 'Hardest questions']];
const MAX = 50;

/** A date from <input type="date"> as a moment in this device's time zone. */
const moment = (value, endOfDay) => new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00'}`).toISOString();

function Table({ label, head, rows }) {
  return (
    <div className="fc-sheet" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead><tr>{head.map((cell, i) => <th key={i} scope="col" title={cell}><span>{cell}</span></th>)}</tr></thead>
        <tbody>{rows.map(({ key, cells }) => <tr key={key}>{cells.map((cell, i) => <td key={i} className={typeof cell === 'string' && cell.length > 40 ? 'long' : ''}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ByQuiz({ report }) {
  return (
    <Table label="By quiz" head={['Quiz', 'Eligible', 'Attempted', 'Average', 'Highest', 'Passed']}
      rows={report.quizzes.map((q) => ({ key: q.id, cells: [q.title, q.eligible, q.attempted, percent(q.average), percent(q.highest), percent(q.passPercent)] }))} />
  );
}

function ByStudent({ report }) {
  const { quizzes, students } = report;
  if (!students.length) return <p className="muted">No students match these choices.</p>;
  return (
    <Table label="By student" head={['Roll no', 'Student', ...quizzes.map((q) => q.title), 'Attempted', 'Average', 'Passed']}
      rows={students.map((s) => ({ key: s.regId, cells: [s.regId, s.name, ...quizzes.map((q) => percent(s.scores[q.id])), `${s.attempted} of ${quizzes.length}`, percent(s.average), s.passed] }))} />
  );
}

function Hardest({ report }) {
  if (!report.hardest.length) return <p className="muted">No one has answered these quizzes yet.</p>;
  return (
    <Table label="Hardest questions" head={['Quiz', 'Q', 'Question', 'Got it right']}
      rows={report.hardest.map((h) => ({ key: `${h.quizId}-${h.number}`, cells: [h.quiz, h.number, h.question, `${h.correctPercent}% of ${h.asked}`] }))} />
  );
}

const VIEWS = { quiz: ByQuiz, student: ByStudent, hardest: Hardest };

export function ReportsPage() {
  const toast = useToast();
  const [quizzes, setQuizzes] = useState(null);
  const [picked, setPicked] = useState([]);
  const [filters, setFilters] = useState({ year: '', section: '', pass: '', from: '', to: '' });
  const sections = useSections();
  const [report, setReport] = useState(null);
  const [tab, setTab] = useState('quiz');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/reports/quizzes')
      .then((data) => {
        setQuizzes(data.items);
        setFilters((now) => ({ ...now, pass: String(data.pass) }));
      })
      .catch((err) => setError(err.message));
  }, []);

  // A changed choice makes the shown report stale, so it is cleared: the export always matches the screen.
  const change = (name) => (event) => {
    setFilters((now) => ({ ...now, [name]: event.target.value, ...(name === 'year' && { section: '' }) }));
    setReport(null);
  };
  const pick = (id) => {
    setPicked((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]));
    setReport(null);
  };

  const show = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const query = new URLSearchParams({
      quizIds: picked.join(','),
      pass: filters.pass,
      ...(filters.year && { year: filters.year }),
      ...(filters.section && { section: filters.section }),
      ...(filters.from && { from: moment(filters.from, false) }),
      ...(filters.to && { to: moment(filters.to, true) }),
    });
    try {
      const chosen = sections.find((item) => String(item.id) === filters.section);
      setReport({ ...(await api(`/reports?${query}`)), sectionText: chosen ? sectionLabel(chosen) : '' });
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const download = async (format) => {
    setError('');
    try {
      await downloadReport(report, format);
      toast('Report downloaded');
    } catch {
      setError('The file could not be made. Try another format.');
    }
  };

  const View = VIEWS[tab];

  return (
    <>
      <PageHeader
        eyebrow={picked.length ? `${plural(picked.length, 'quiz', 'quizzes')} chosen` : 'Choose quizzes'}
        title="Reports"
        action={(
          <RowMenu label="Export the report" className="btn btn-primary clay" disabled={!report} items={formatItems(download)}>
            <Download aria-hidden="true" />Export
          </RowMenu>
        )}
      />
      <ErrorNote>{error}</ErrorNote>
      {quizzes && !quizzes.length && (
        <EmptyState icon={ClipboardList} title="No published quizzes yet">Summaries by quiz, student and question appear once you publish a quiz.</EmptyState>
      )}
      {quizzes && quizzes.length > 0 && (
        <form className="fc-form" onSubmit={show}>
          <fieldset className="fc-card clay">
            <legend className="sr-only">Quizzes</legend>
            <h2 aria-hidden="true">Quizzes</h2>
            <ul className="fc-pickers neu-in">
              {quizzes.map((quiz) => (
                <li key={quiz.id}>
                  <label className="check">
                    <input type="checkbox" checked={picked.includes(quiz.id)} onChange={() => pick(quiz.id)} disabled={!picked.includes(quiz.id) && picked.length >= MAX} />
                    <span><strong>{quiz.title}</strong> <span className="muted">{quiz.subject}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <fieldset className="fc-card clay">
            <legend className="sr-only">Narrow it down</legend>
            <h2 aria-hidden="true">Narrow it down</h2>
            <div className="fc-fields">
              <Field label="Year" icon={GraduationCap}>
                <select value={filters.year} onChange={change('year')}>
                  <option value="">All years</option>
                  {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n}</option>)}
                </select>
              </Field>
              {sections.length > 0 && (
                <Field label="Section" icon={GraduationCap}>
                  <select value={filters.section} onChange={change('section')}>
                    <option value="">All sections</option>
                    {sectionChoices(sections, filters.year).map((item) => <option key={item.id} value={item.id}>{item.text}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Pass mark %">
                <input type="number" min="1" max="100" required value={filters.pass} onChange={change('pass')} />
              </Field>
              {/* No icon of our own: the browser's date control has one, and phones need the width. */}
              <Field label="From"><input type="date" value={filters.from} onChange={change('from')} /></Field>
              <Field label="To"><input type="date" value={filters.to} onChange={change('to')} min={filters.from} /></Field>
            </div>
            <button type="submit" className="btn btn-primary btn-sm clay self-start" disabled={busy || !picked.length}>{busy ? 'Working…' : 'Show report'}</button>
          </fieldset>
        </form>
      )}
      {report && (
        <>
          <div className="tabs neu-in fc-views" role="tablist" aria-label="Report view">
            {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
          </div>
          <View report={report} />
        </>
      )}
    </>
  );
}
