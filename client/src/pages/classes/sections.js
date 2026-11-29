// The list of sections, for forms and filters.
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';

export const sectionLabel = (section) => `Year ${section.year} · Section ${section.name}`;

/** Options for a section filter: one year's sections by name, or all of them with their year. */
export const sectionChoices = (sections, year) => sections
  .filter((section) => !year || section.year === Number(year))
  .map((section) => ({ id: section.id, text: year ? `Section ${section.name}` : sectionLabel(section) }));

/** Every section, in year and name order. Empty until loaded, when none are set up, or when not wanted. */
export function useSections(wanted = true) {
  const [sections, setSections] = useState([]);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    api('/classes/sections')
      .then((data) => live && setSections([...data.items].sort((a, b) => a.year - b.year || a.name.localeCompare(b.name))))
      // Without the list the section choices are simply not offered.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted]);
  return sections;
}
