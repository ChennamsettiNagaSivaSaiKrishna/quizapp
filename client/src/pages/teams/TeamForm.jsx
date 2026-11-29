// New team and Edit team: name, project, members and the lead.
import { Check, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet, SheetActions } from '../../components/Sheet.jsx';
import { ErrorNote, Field, plural, useDebounced } from '../../components/ui.jsx';
import { sectionLabel, useSections } from '../classes/sections.js';

/** `space` is the team being edited, or null for a new one. `sectionId` starts a new team in that section. */
export function TeamForm({ space, sectionId: from = null, onClose, onSaved }) {
  const sections = useSections();
  // A team that already has a section keeps it.
  const fixed = space?.team.section?.id ?? from;
  const [sectionId, setSectionId] = useState(fixed ?? '');
  const [name, setName] = useState(space?.team.name ?? '');
  const [project, setProject] = useState(space?.team.project ?? '');
  const [members, setMembers] = useState(() => space?.members.map(({ id, name: who, regId }) => ({ id, name: who, regId })) ?? []);
  const [leadId, setLeadId] = useState(space?.team.leadId ?? '');
  const [search, setSearch] = useState('');
  const [found, setFound] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const term = useDebounced(search.trim());
  const teamId = space?.team.id ?? null;
  const chosen = new Set(members.map((m) => m.id));
  // Once sections are set up, a new team is picked from one of them.
  const choose = sections.length > 0 && !sectionId && !space;

  useEffect(() => {
    let live = true;
    api(`/teams/students?${new URLSearchParams({ ...(term && { search: term }), ...(sectionId && { section: sectionId }) })}`)
      .then((data) => live && setFound(data.items))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [term, sectionId]);

  const pickSection = (e) => {
    setSectionId(e.target.value);
    // A new team's members all come from the chosen section.
    if (!space) {
      setMembers([]);
      setLeadId('');
    }
  };

  const toggle = (student) => {
    if (chosen.has(student.id)) {
      setMembers((now) => now.filter((m) => m.id !== student.id));
      if (String(leadId) === String(student.id)) setLeadId('');
    } else setMembers((now) => [...now, { id: student.id, name: student.name, regId: student.regId }]);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!name.trim()) return setError('Give the team a name');
    if (choose) return setError('Choose the section');
    if (!members.length) return setError('Choose at least one member');
    if (!leadId) return setError('Choose the team lead');
    setBusy(true);
    setError('');
    try {
      const saved = await api(teamId ? `/teams/${teamId}` : '/teams', {
        method: teamId ? 'PATCH' : 'POST',
        body: { name, project, memberIds: members.map((m) => m.id), leadId: Number(leadId), ...(sectionId && { sectionId: Number(sectionId) }) },
      });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title={space ? 'Edit team' : 'New team'} onClose={onClose} busy={busy}>
      <form className="form" onSubmit={save} noValidate>
        <Field label="Team name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <Field label="Project"><input value={project} onChange={(e) => setProject(e.target.value)} maxLength={200} /></Field>

        {sections.length > 0 && (
          <Field label="Section">
            <select value={sectionId} onChange={pickSection} disabled={Boolean(fixed)}>
              <option value="">{space ? 'No section yet' : 'Choose the section'}</option>
              {sections.map((item) => <option key={item.id} value={item.id}>{sectionLabel(item)}</option>)}
            </select>
          </Field>
        )}

        <div className="picker">
          <div className="picker-head"><strong>{plural(members.length, 'member')}</strong></div>
          {members.length > 0 && (
            <ul className="tm-chosen">
              {members.map((m) => (
                <li key={m.id}><button type="button" className="pick" onClick={() => toggle(m)} aria-label={`Remove ${m.name}`}>{m.name}<X aria-hidden="true" /></button></li>
              ))}
            </ul>
          )}
          <div className="picker-tools">
            <span className="input-wrap neu-in">
              <Search aria-hidden="true" />
              <input type="search" aria-label="Search students" placeholder="Search name or roll number" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} />
            </span>
          </div>
          <ul className="picker-list neu-in">
            {choose && <li className="muted">Choose the section to see its students</li>}
            {!choose && found.map((student) => {
              const elsewhere = student.teamId && student.teamId !== teamId;
              return (
                <li key={student.id}>
                  <label>
                    <input type="checkbox" checked={chosen.has(student.id)} disabled={elsewhere} onChange={() => toggle(student)} />
                    <span className="mono">{student.regId}</span>
                    <span>{student.name}{elsewhere && <span className="muted"> · in {student.teamName}</span>}</span>
                  </label>
                </li>
              );
            })}
            {!choose && !found.length && <li className="muted">No students match</li>}
          </ul>
        </div>

        <Field label="Team lead">
          <select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
            <option value="">{members.length ? 'Choose the lead' : 'Add members first'}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        {space && <p className="ex-note">Unfinished tasks of anyone you remove go back to “Not assigned”.</p>}
        <ErrorNote>{error}</ErrorNote>
        <SheetActions onCancel={onClose} busy={busy}>
          <button type="submit" className="btn btn-primary clay" disabled={busy}><Check aria-hidden="true" />{space ? 'Save team' : 'Create team'}</button>
        </SheetActions>
      </form>
    </Sheet>
  );
}
