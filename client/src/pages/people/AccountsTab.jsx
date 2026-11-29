// The list for students or faculty: search, filters, selection, row and bulk actions.
import { Check, ChevronLeft, ChevronRight, KeyRound, Pencil, Plus, RotateCcw, Search, Trash2, Upload, UserCheck, UserX, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { sectionLabel, useSections } from '../classes/sections.js';
import { initials } from '../../avatar/Avatar.jsx';
import { RowMenu } from '../../components/Menu.jsx';
import { EmptyState, PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural, useDebounced, useToast } from '../../components/ui.jsx';
import { AccountForm } from './AccountForm.jsx';
import { BulkEdit, ConfirmAction, DONE } from './BulkSheets.jsx';
import { UploadSheet } from './UploadSheet.jsx';

const PAGE_SIZE = 20;

export function statusOf(account) {
  if (account.deletedAt) return { key: 'off', text: 'Deleted' };
  if (!account.active) return { key: 'off', text: 'Deactivated' };
  if (account.mustChangePassword) return { key: 'new', text: 'Must set password' };
  return { key: 'ok', text: 'Active' };
}

function Tick({ checked, onChange, label }) {
  return (
    <label className="tick">
      <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} />
      <span className="box neu-in" aria-hidden="true"><Check /></span>
    </label>
  );
}

export function AccountsTab({ role, tabs }) {
  const student = role === 'student';
  const area = student ? 'students' : 'faculty';
  const one = student ? 'student' : 'faculty account';
  const { user } = useAuth();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const [year, setYear] = useState(() => (student ? params.get('year') ?? '' : ''));
  const [section, setSection] = useState(() => (student ? params.get('section') ?? '' : ''));
  const sections = useSections(student);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [sheet, setSheet] = useState(null); // { type, ... }
  const term = useDebounced(search.trim());

  const query = new URLSearchParams({ ...(term && { search: term }), ...(year && { year }), ...(section && { section }), status }).toString();

  const load = useCallback(async () => {
    try {
      const result = await api(`/${area}?${query}&page=${page}&limit=${PAGE_SIZE}`);
      // After deleting the last row of the last page, step back one.
      if (!result.items.length && page > 1) return setPage(page - 1);
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message);
    }
    return undefined;
  }, [area, query, page]);

  useEffect(() => {
    load();
  }, [load]);

  // A new search or filter starts at page 1 with nothing selected.
  const filter = (set) => (e) => {
    set(e.target.value);
    setPage(1);
    setSelected(new Set());
  };

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const deletedView = status === 'deleted';
  const selectable = items.filter((item) => item.id !== user.id);
  const allOnPage = selectable.length > 0 && selectable.every((item) => selected.has(item.id));

  const toggle = (id) => setSelected((now) => {
    const next = new Set(now);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const togglePage = () => setSelected((now) => {
    const next = new Set(now);
    selectable.forEach((item) => (allOnPage ? next.delete(item.id) : next.add(item.id)));
    return next;
  });
  const selectAll = async () => {
    const { ids } = await api(`/${area}/ids?${query}`);
    setSelected(new Set(ids.filter((id) => id !== user.id)));
  };

  const finished = (text) => {
    setSheet(null);
    setSelected(new Set());
    toast(text);
    load();
  };

  const act = (action, ids) => setSheet({ type: 'confirm', action, ids });

  const menuFor = (account) => {
    const self = account.id === user.id;
    if (account.deletedAt) {
      return [
        { text: 'Restore', icon: RotateCcw, onSelect: () => act('restore', [account.id]) },
        { text: 'Erase forever', icon: Trash2, danger: true, onSelect: () => act('purge', [account.id]) },
      ];
    }
    return [
      { text: 'Edit', icon: Pencil, onSelect: () => setSheet({ type: 'form', account }) },
      !self && { text: 'Reset password', icon: KeyRound, onSelect: () => act('reset', [account.id]) },
      !self && (account.active
        ? { text: 'Deactivate', icon: UserX, onSelect: () => act('deactivate', [account.id]) }
        : { text: 'Activate', icon: UserCheck, onSelect: () => act('activate', [account.id]) }),
      !self && { text: 'Delete', icon: Trash2, danger: true, onSelect: () => act('delete', [account.id]) },
    ];
  };

  const filtering = term || year || section || status !== 'all';
  const from = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(page * PAGE_SIZE, total);
  const ids = [...selected];

  return (
    <>
      <PageHeader
        eyebrow={student ? (data ? plural(total, filtering ? 'matching student' : 'student') : 'Your class') : 'Every faculty member has full admin rights'}
        title={student ? 'Students' : 'Faculty'}
        action={(
          <div className="row-actions">
            {student && <button type="button" className="btn btn-soft" onClick={() => setSheet({ type: 'upload' })}><Upload aria-hidden="true" />Upload list</button>}
            <button type="button" className="btn btn-primary clay" onClick={() => setSheet({ type: 'form' })}><Plus aria-hidden="true" />{student ? 'Add student' : 'Add faculty'}</button>
          </div>
        )}
      />
      {tabs}

      <div className="toolbar">
        <span className="input-wrap neu-in search">
          <Search aria-hidden="true" />
          <input type="search" aria-label="Search name, ID or mobile" placeholder="Search name, ID or mobile" value={search} onChange={filter(setSearch)} maxLength={60} />
        </span>
        {student && (
          <span className="input-wrap neu-in select">
            <select aria-label="Year" value={year} onChange={(e) => { filter(setYear)(e); if (section !== 'none') setSection(''); }}>
              <option value="">All years</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Year {n}</option>)}
            </select>
          </span>
        )}
        {student && sections.length > 0 && (
          <span className="input-wrap neu-in select">
            <select aria-label="Section" value={section} onChange={filter(setSection)}>
              <option value="">Every section</option>
              <option value="none">No section</option>
              {sections.filter((item) => !year || String(item.year) === year).map((item) => <option key={item.id} value={item.id}>{sectionLabel(item)}</option>)}
            </select>
          </span>
        )}
        <span className="input-wrap neu-in select">
          <select aria-label="Status" value={status} onChange={filter(setStatus)}>
            <option value="all">Status: all</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
            <option value="deleted">Deleted</option>
          </select>
        </span>
      </div>

      <ErrorNote>{error}</ErrorNote>

      {data && !items.length && (
        <EmptyState icon={Users} title={filtering ? 'Nothing matches' : `No ${student ? 'students' : 'faculty'} yet`}>
          {filtering ? 'Try another search or clear the filters.' : 'Add them one by one, or upload your class list from Excel.'}
        </EmptyState>
      )}

      {items.length > 0 && (
        <div className="table-card clay">
          <table className={`people${student ? '' : ' faculty'}`}>
            <thead>
              <tr>
                <th className="col-tick"><Tick checked={allOnPage} onChange={togglePage} label="Select this page" /></th>
                <th>ID</th>
                <th>Name</th>
                {student && <th>Year</th>}
                {student && <th>Section</th>}
                <th>Mobile</th>
                <th>Status</th>
                <th className="col-menu"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((account) => {
                const state = statusOf(account);
                const self = account.id === user.id;
                return (
                  <tr key={account.id} className={selected.has(account.id) ? 'sel' : ''}>
                    <td className="col-tick">
                      {self ? <span className="avatar clay small" aria-hidden="true">{initials(account.name)}</span>
                        : <Tick checked={selected.has(account.id)} onChange={() => toggle(account.id)} label={`Select ${account.name}`} />}
                    </td>
                    <td className="col-id mono">{account.regId}</td>
                    <td className="col-name">{account.name}{self && <span className="muted"> (you)</span>}<small>{account.email || 'No email'}</small></td>
                    {student && <td className="col-year">{account.year ? <><span className="phone-only">Year </span>{account.year}{account.section && <span className="phone-only"> · {account.section}</span>}</> : <span className="muted">—</span>}</td>}
                    {student && <td className="col-section">{account.section ?? <span className="muted">—</span>}</td>}
                    <td className="col-phone mono">{account.phone || <span className="muted">—</span>}</td>
                    <td className="col-status"><span className={`status ${state.key}`}><i />{state.text}</span></td>
                    <td className="col-menu"><RowMenu label={`Actions for ${account.name}`} items={menuFor(account)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="table-foot">
            <span>{from}–{to} of {total}</span>
            <span className="pager">
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft aria-hidden="true" /></button>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setPage(page + 1)} disabled={to >= total} aria-label="Next page"><ChevronRight aria-hidden="true" /></button>
            </span>
          </div>
        </div>
      )}

      {ids.length > 0 && (
        <div className="bulk glass" role="region" aria-label="Selected accounts">
          <span className="count">{ids.length} selected</span>
          {total > ids.length && <button type="button" className="btn btn-sm btn-soft" onClick={selectAll}>Select all {total}</button>}
          {deletedView ? (
            <>
              <button type="button" className="btn btn-sm btn-soft" onClick={() => act('restore', ids)}><RotateCcw aria-hidden="true" /><span className="txt">Restore</span></button>
              <button type="button" className="btn btn-sm btn-soft danger" onClick={() => act('purge', ids)}><Trash2 aria-hidden="true" /><span className="txt">Erase forever</span></button>
            </>
          ) : (
            <>
              {student && <button type="button" className="btn btn-sm btn-soft" onClick={() => setSheet({ type: 'bulk-edit', ids })}><Pencil aria-hidden="true" /><span className="txt">Edit</span></button>}
              <button type="button" className="btn btn-sm btn-soft" onClick={() => act('reset', ids)}><KeyRound aria-hidden="true" /><span className="txt">Reset password</span></button>
              <button type="button" className="btn btn-sm btn-soft" onClick={() => act('deactivate', ids)}><UserX aria-hidden="true" /><span className="txt">Deactivate</span></button>
              <button type="button" className="btn btn-sm btn-soft danger" onClick={() => act('delete', ids)}><Trash2 aria-hidden="true" /><span className="txt">Delete</span></button>
            </>
          )}
          <button type="button" className="btn btn-sm btn-soft" onClick={() => setSelected(new Set())}>Done</button>
        </div>
      )}

      {sheet?.type === 'form' && (
        <AccountForm role={role} account={sheet.account} sections={sections} onClose={() => setSheet(null)} onSaved={(saved) => finished(sheet.account ? `Saved ${saved.name}` : `Added ${saved.name}`)} />
      )}
      {sheet?.type === 'upload' && (
        <UploadSheet onClose={() => { setSheet(null); load(); }} />
      )}
      {sheet?.type === 'bulk-edit' && (
        <BulkEdit area={area} ids={sheet.ids} one={one} sections={sections} onClose={() => setSheet(null)}
          onDone={(result) => finished(`Updated ${plural(result.done, one)}${result.leftTeams ? `. ${result.leftTeams} left their team` : ''}`)} />
      )}
      {sheet?.type === 'confirm' && (
        <ConfirmAction area={area} one={one} action={sheet.action} ids={sheet.ids} onClose={() => setSheet(null)}
          onDone={(count) => finished(`${DONE[sheet.action]} ${plural(count, one)}`)} />
      )}
    </>
  );
}
