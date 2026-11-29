// The XP ranking for faculty: real names, year and section filters, search and export.
import { ChevronDown, Download, Filter, Search, Trophy } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { RowMenu } from '../../components/Menu.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useDebounced, useToast } from '../../components/ui.jsx';
import { sectionChoices, sectionLabel, useSections } from '../classes/sections.js';
import { formatItems } from '../results/ResultsButton.jsx';
import { RankRow } from './RankRow.jsx';
import { downloadStandings } from './standingsFile.js';
import { LoadMore, useRanked } from './useRanked.jsx';

const query = ({ year, section, search }) =>
  `/leaderboard?${new URLSearchParams({ ...(year ? { year } : {}), ...(section ? { section } : {}), ...(search ? { search } : {}) })}`;

/** Exports what the filters show. `sectionText` names the section in the file. */
export function ExportRanking({ year, section, sectionText, search, onError }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const download = async (format) => {
    setBusy(true);
    onError('');
    try {
      const path = query({ year, section, search });
      const data = await api(`${path}${path.endsWith('?') ? '' : '&'}all=1`);
      await downloadStandings(data.items, { year, section: sectionText, search }, format);
      toast('Leaderboard downloaded');
    } catch (error) {
      onError(error.status === undefined ? 'The file could not be made. Try another format.' : error.message);
    }
    setBusy(false);
  };
  return (
    <span className="split">
      <button type="button" className="btn btn-soft btn-sm" onClick={() => download('xlsx')} disabled={busy} aria-label="Export the leaderboard to Excel">
        <Download aria-hidden="true" />{busy ? 'Preparing…' : 'Export'}
      </button>
      <RowMenu label="Choose a leaderboard format" className="btn btn-soft btn-sm" disabled={busy} items={formatItems(download)}>
        <ChevronDown aria-hidden="true" />
      </RowMenu>
    </span>
  );
}

/** One faculty ranking row's second line. */
export const standingDetail = (item) => [
  item.regId,
  item.year ? `year ${item.year}${item.section ? ` ${item.section}` : ''}` : '',
  `level ${item.level}`,
  item.anonymous ? 'anonymous to students' : '',
].filter(Boolean).join(' · ');

export function Standings() {
  const [params] = useSearchParams();
  const sections = useSections();
  const [search, setSearch] = useState('');
  // The Classes screen links here with a year already chosen.
  const [year, setYear] = useState(params.get('year') ?? '');
  const [section, setSection] = useState('');
  const [exportError, setExportError] = useState('');
  const term = useDebounced(search.trim());
  const { data, error, more, hasMore } = useRanked(query({ year, section, search: term }));
  const narrowed = Boolean(year || section || term);
  const chosen = sections.find((item) => String(item.id) === section);

  return (
    <>
      <PageHeader
        eyebrow={data ? `${plural(data.total, 'student')} ${narrowed ? 'found' : 'with points'}` : 'Faculty'}
        title="Leaderboard"
        action={data?.total ? <ExportRanking year={year} section={section} sectionText={chosen ? sectionLabel(chosen) : ''} search={term} onError={setExportError} /> : null}
      />
      <div className="toolbar">
        <span className="input-wrap neu-in search">
          <Search aria-hidden="true" />
          <input type="search" aria-label="Search by name or ID" placeholder="Search by name or ID" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} />
        </span>
        <span className="input-wrap neu-in select">
          <Filter aria-hidden="true" />
          <select aria-label="Year" value={year} onChange={(e) => { setYear(e.target.value); setSection(''); }}>
            <option value="">Every year</option>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n}</option>)}
          </select>
        </span>
        {sections.length > 0 && (
          <span className="input-wrap neu-in select">
            <Filter aria-hidden="true" />
            <select aria-label="Section" value={section} onChange={(e) => setSection(e.target.value)}>
              <option value="">Every section</option>
              {sectionChoices(sections, year).map((item) => <option key={item.id} value={item.id}>{item.text}</option>)}
            </select>
          </span>
        )}
      </div>
      <ErrorNote>{exportError || error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && !data.total && (
        <EmptyState icon={Trophy} title={narrowed ? 'Nothing matches' : 'No rankings yet'}>
          {narrowed ? 'Try another name, ID, year or section.' : 'Rankings appear once students start earning points from quizzes.'}
        </EmptyState>
      )}
      {data && data.total > 0 && (
        <>
          <ul className="rw-list">
            {data.items.map((item) => (
              <RankRow key={item.id} row={item} points={`${item.xp.toLocaleString('en-IN')} XP`} detail={standingDetail(item)} />
            ))}
          </ul>
          <LoadMore hasMore={hasMore} more={more} shown={data.items.length} />
        </>
      )}
    </>
  );
}
