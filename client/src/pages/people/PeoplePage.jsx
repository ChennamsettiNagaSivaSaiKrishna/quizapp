import { useSearchParams } from 'react-router-dom';
import { AccountsTab } from './AccountsTab.jsx';
import { SubjectsTab } from './SubjectsTab.jsx';

const TABS = [
  { id: 'students', label: 'Students' },
  { id: 'faculty', label: 'Faculty' },
  { id: 'subjects', label: 'Subjects' },
];

export function PeoplePage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'students';

  const tabs = (
    <div className="tabs neu-in" role="tablist" aria-label="People and subjects">
      {TABS.map(({ id, label }) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setParams(id === 'students' ? {} : { tab: id })}>
          {label}
        </button>
      ))}
    </div>
  );

  if (tab === 'subjects') return <SubjectsTab tabs={tabs} />;
  // key: switching tab starts with fresh filters and selection.
  return <AccountsTab key={tab} role={tab === 'faculty' ? 'faculty' : 'student'} tabs={tabs} />;
}
