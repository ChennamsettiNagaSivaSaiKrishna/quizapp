// Years, sections and putting students in them. Faculty only.
import { HttpError } from '../../lib/httpError.js';
import { isDuplicate, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { sectionLabel, settleTeams } from './placement.js';

export const MAX_ADD = 500;
// These years are always listed; later ones appear once something is in them.
const USUAL_YEARS = 4;

const notFound = (what = 'Section') => new HttpError(404, 'not_found', `${what} not found`);
const conflict = (message) => new HttpError(409, 'conflict', message);

const sectionName = (value) => v.text(value, 'Section name', { max: 20 });
function yearOf(value) {
  const year = v.year(value);
  if (!year) throw v.bad('Choose a year');
  return year;
}

/** Semesters are numbered right through: year 2 runs semesters 3 and 4. */
const semesterOf = (year, term) => (term ? (year - 1) * 2 + term : null);

export function classesService({ db, model, sessions }) {
  async function found(id) {
    const section = await model.section(id);
    if (!section) throw notFound();
    return section;
  }

  const person = (row, leads = false) => ({
    id: row.id,
    regId: row.regId,
    name: row.name,
    active: Boolean(row.active),
    sectionId: row.sectionId,
    section: row.section ?? null,
    team: row.teamId ? { id: row.teamId, name: row.teamName, ...(leads ? { lead: row.leadId === row.id } : {}) } : null,
  });

  /** Would moving into this section take them out of their team? */
  const leaves = (row, sectionId) => Boolean(row.teamId && row.teamSectionId !== null && row.teamSectionId !== sectionId);

  const taken = (error) => (isDuplicate(error) ? conflict('That year already has a section with this name') : error);

  async function detail(id) {
    const section = await found(id);
    const [students, teams, terms] = await Promise.all([model.students(id), model.teams(id), model.terms()]);
    const term = terms.get(section.year) ?? null;
    return {
      section: { id: section.id, year: section.year, name: section.name, label: sectionLabel(section.year, section.name), semester: semesterOf(section.year, term) },
      students: students.map((row) => person(row, true)),
      teams,
    };
  }

  /**
   * What the end of a year would do, worked out from locked rows. Sections move up with their students
   * and teams; the last year is switched off instead. Nothing is erased.
   */
  async function plan(connection, year) {
    const sections = await model.lockSections(connection);
    const people = await model.enrolled(connection);
    const teams = await model.teamSections(connection);
    const live = (person) => person.active && !person.deletedAt;
    const last = Math.max(USUAL_YEARS, ...sections.map((s) => s.year), ...people.filter(live).map((p) => p.year ?? 0));
    const to = year < last ? year + 1 : null;

    const moving = sections.filter((s) => s.year === year);
    const movingIds = new Set(moving.map((s) => s.id));
    const these = people.filter((p) => movingIds.has(p.sectionId) || (p.year === year && live(p)));
    // Moving up takes a switched-off student's seat along; finishing only switches off those still on.
    const counted = (p) => (to ? !p.deletedAt : live(p));

    // The year above has to be empty, apart from sections with nothing in them.
    const above = to ? sections.filter((s) => s.year === to) : [];
    const aboveIds = new Set(above.map((s) => s.id));
    const taken = to !== null && (people.some((p) => (p.year === to && live(p)) || aboveIds.has(p.sectionId)) || teams.some((id) => aboveIds.has(id)));

    return {
      year,
      to,
      blocked: taken ? `Year ${to} still has students or teams. Move year ${to} up first.` : null,
      students: these.filter(counted).length,
      unplaced: these.filter((p) => counted(p) && !movingIds.has(p.sectionId)).length,
      teams: teams.filter((id) => movingIds.has(id)).length,
      sections: moving.map((s) => ({
        name: s.name,
        students: people.filter((p) => p.sectionId === s.id && counted(p)).length,
        teams: teams.filter((id) => id === s.id).length,
      })),
      ids: these.map((p) => p.id),
      movingIds: [...movingIds],
      // An empty section above with the same name as one arriving is in its way.
      clearIds: above.filter((s) => moving.some((m) => m.name.toLowerCase() === s.name.toLowerCase())).map((s) => s.id),
    };
  }

  return {
    detail,

    /**
     * With dryRun, says what would happen. Otherwise does it, but only if `expect` still matches the
     * number of students, so a screen left open cannot move a different group.
     */
    async moveUp(yearValue, body) {
      const year = yearOf(yearValue);
      const done = await withTransaction(db, async (connection) => {
        const found = await plan(connection, year);
        const { ids, movingIds, clearIds, ...shown } = found;
        if (body?.dryRun === true) return { shown, touched: [] };
        if (found.blocked) throw conflict(found.blocked);
        if (!found.students && !movingIds.length) throw conflict(`Year ${year} has nobody to move`);
        if (body?.expect !== found.students) throw conflict('The year has changed since you looked. Open this again.');
        if (found.to) {
          await model.removeSections(connection, clearIds);
          await model.raiseSections(connection, movingIds, found.to);
          await model.raiseStudents(connection, ids, found.to);
        } else {
          // Their teams stay, with no section.
          await model.switchOff(connection, ids);
          await model.removeSections(connection, movingIds);
        }
        await model.restartTerms(connection, found.to ? [year, found.to] : [year]);
        return { shown, touched: ids };
      });
      done.touched.forEach((id) => sessions.forget(id));
      return done.shown;
    },

    async overview() {
      const [sections, unplaced, counts, terms] = await Promise.all([model.sections(), model.unplaced(), model.yearCounts(), model.terms()]);
      const used = [...sections.map((s) => s.year), ...counts.keys(), ...terms.keys()];
      const last = Math.max(USUAL_YEARS, ...used);
      return {
        years: Array.from({ length: last }, (_, i) => {
          const year = i + 1;
          const term = terms.get(year) ?? null;
          return {
            year,
            term,
            semester: semesterOf(year, term),
            students: counts.get(year) ?? 0,
            unplaced: unplaced.get(year) ?? 0,
            sections: sections.filter((s) => s.year === year).map(({ id, name, students, teams }) => ({ id, name, students, teams })),
          };
        }),
      };
    },

    /** Every section as a choice for forms and filters. */
    async choices() {
      return { items: (await model.sections()).map(({ id, year, name }) => ({ id, year, name })) };
    },

    async setTerm(yearValue, body) {
      const year = yearOf(yearValue);
      const term = body?.term ?? null;
      if (term !== null && term !== 1 && term !== 2) throw v.bad('A year is annual, or in its first or second semester');
      await model.setTerm(year, term);
      return { year, term, semester: semesterOf(year, term) };
    },

    async add(body) {
      const year = yearOf(body?.year);
      const name = sectionName(body?.name);
      try {
        return { id: await model.add(year, name), year, name };
      } catch (error) {
        throw taken(error);
      }
    },

    async rename(id, body) {
      const section = await found(id);
      const name = sectionName(body?.name);
      try {
        await model.rename(id, name);
      } catch (error) {
        throw taken(error);
      }
      return { id, year: section.year, name };
    },

    async remove(id) {
      await found(id);
      if (!(await model.removeEmpty(id))) throw conflict('Move its students and teams out first. Only an empty section can be removed.');
    },

    async candidates(id, query) {
      const section = await found(id);
      const search = typeof query?.search === 'string' ? query.search.trim().slice(0, 60) : '';
      const rows = await model.candidates(section, search, 100);
      return { items: rows.map((row) => ({ ...person(row), leavesTeam: leaves(row, id) })) };
    },

    /**
     * Puts students in a section, either chosen on screen (`studentIds`) or from a list of roll
     * numbers (`regIds`). Those who cannot be added come back with a reason. With dryRun nothing moves.
     */
    async addStudents(id, body) {
      const section = await found(id);
      const byRoll = Array.isArray(body?.regIds);
      const asked = byRoll ? body.regIds : body?.studentIds;
      if (!Array.isArray(asked) || !asked.length) throw v.bad('Choose at least one student');
      if (asked.length > MAX_ADD) throw v.bad(`Add at most ${MAX_ADD} students at a time`);

      const skipped = [];
      let wanted;
      if (byRoll) {
        const regIds = [...new Set(asked.map((value) => String(value ?? '').trim().toUpperCase()).filter(Boolean))];
        const readable = regIds.filter((value) => /^[A-Z0-9_-]{4,24}$/.test(value));
        const rows = new Map((await model.peopleByRegIds(readable)).map((row) => [row.regId.toUpperCase(), row]));
        wanted = [];
        for (const regId of regIds) {
          const row = rows.get(regId);
          if (row) wanted.push(row);
          else skipped.push({ regId: regId.slice(0, 24), reason: 'No student with this roll number' });
        }
      } else {
        const ids = v.idList(asked, { max: MAX_ADD });
        wanted = await model.peopleByIds(ids);
        if (wanted.length !== ids.length) throw notFound('Student');
      }

      const good = [];
      for (const row of wanted) {
        let reason = '';
        if (!row.active) reason = 'This student is switched off';
        else if (row.sectionId === id) reason = 'Already in this section';
        else if (row.year && row.year !== section.year) reason = `In year ${row.year}, not year ${section.year}`;
        if (reason) skipped.push({ regId: row.regId, reason });
        else good.push(row);
      }

      let left = [];
      if (good.length && body.dryRun !== true) {
        const ids = good.map((row) => row.id);
        await withTransaction(db, async (connection) => {
          await model.place(connection, ids, section);
          left = await settleTeams(connection, ids);
        });
      }
      return {
        ready: good.map((row) => ({ ...person(row), leavesTeam: leaves(row, id) })),
        added: body.dryRun === true ? 0 : good.length,
        leftTeams: left.length,
        skipped,
      };
    },

    async removeStudent(id, studentId) {
      await found(id);
      const [row] = await model.peopleByIds([studentId]);
      if (!row || row.sectionId !== id) throw notFound('Student');
      await withTransaction(db, async (connection) => {
        await model.unplace(connection, studentId);
        await settleTeams(connection, [studentId]);
      });
      return detail(id);
    },
  };
}
