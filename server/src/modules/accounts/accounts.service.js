import { HttpError } from '../../lib/httpError.js';
import { hashPassword } from '../../lib/password.js';
import { isDuplicate, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { settleTeams, teamsOf } from '../classes/placement.js';
import { forcePasswordChange } from '../quizzes/options.js';

export const MAX_UPLOAD_ROWS = 2000;
const ACTIONS = ['update', 'delete', 'restore', 'purge', 'reset'];

const notFound = () => new HttpError(404, 'not_found', 'Account not found');
const idTaken = (deleted) =>
  new HttpError(409, 'duplicate', deleted ? 'That ID belongs to a deleted account. Restore it instead.' : 'That ID is already in use');

export function accountsService({ db, config, model, sessions }) {
  // One hash per request: every new or reset account gets the same default password
  // anyway, and must replace it at first sign-in. Hashing hundreds one by one would
  // take minutes on a small server and block people signing in.
  const defaultHash = () => {
    if (!config.defaultPassword) {
      throw new HttpError(409, 'no_default_password', 'Set DEFAULT_PASSWORD on the server before creating or resetting accounts');
    }
    return hashPassword(config.defaultPassword);
  };

  const forgetAll = (ids) => ids.forEach((id) => sessions.forget(id));

  /**
   * The section a form (sectionId) or a sheet (section: its name, beside the year) means.
   * undefined when neither says anything about it; null for "no section".
   */
  function readSection(sections, body, year) {
    if (body && 'sectionId' in body) {
      const id = v.optionalId(body.sectionId, 'Section');
      if (id === null) return null;
      const section = sections.find((item) => item.id === id);
      if (!section) throw v.bad('That section no longer exists');
      if (year && year !== section.year) throw v.bad(`That section is in year ${section.year}`);
      return section;
    }
    if (!body || !('section' in body)) return undefined;
    const name = v.text(body.section, 'Section', { max: 20, required: false });
    if (name === null) return null;
    if (!year) throw v.bad('Give the year as well as the section');
    const section = sections.find((item) => item.year === year && item.name.toLowerCase() === name.toLowerCase());
    if (!section) throw v.bad(`Year ${year} has no section ${name}. Add it under Classes first.`);
    return section;
  }

  function readNew(role, body, sections) {
    const student = role === 'student';
    const year = student ? v.year(body?.year) : null;
    const section = student ? readSection(sections, body, year) : null;
    return {
      regId: v.regId(body?.regId),
      name: v.text(body?.name, 'Name'),
      year: section?.year ?? year,
      sectionId: section?.id ?? null,
      section: section?.name ?? null,
      email: v.email(body?.email),
      phone: v.phone(body?.phone),
    };
  }

  /** Writes new section or year values, then fixes up teams. Returns how many students left a team. */
  async function moveStudents(connection, ids, columns) {
    if (!('year' in columns) && !('section_id' in columns)) return 0;
    if (!('section_id' in columns)) await model.dropOtherYearSections(connection, ids);
    return (await settleTeams(connection, ids)).length;
  }

  /** Selection must exist, be of this role and not include the person doing it. */
  async function selection(role, actor, ids) {
    const rows = await model.findMany(role, ids);
    if (rows.length !== ids.length) throw notFound();
    if (ids.includes(actor.id)) throw new HttpError(409, 'self', 'You cannot do that to your own account');
    return rows;
  }

  function readChanges(role, changes, sections) {
    const columns = {};
    if (changes && 'active' in changes) columns.active = v.bool(changes.active, 'Active') ? 1 : 0;
    if (role === 'student' && changes && 'year' in changes) columns.year = v.year(changes.year);
    if (role === 'student' && changes && 'sectionId' in changes) {
      const section = readSection(sections, changes, columns.year);
      columns.section_id = section?.id ?? null;
      // Choosing a section sets the year too.
      if (section) columns.year = section.year;
    }
    if (!Object.keys(columns).length) throw v.bad('Choose something to change');
    return columns;
  }

  const keepOneFaculty = async (connection, actor, ids) => {
    const active = await model.lockActiveFaculty(connection);
    if (!active.includes(actor.id)) throw new HttpError(403, 'forbidden', 'Your account is no longer active');
    if (!active.some((id) => !ids.includes(id))) throw new HttpError(409, 'last_faculty', 'There must always be one active faculty account');
  };

  return {
    async create(role, body) {
      const account = readNew(role, body, await model.sections());
      const existing = (await model.taken([account.regId])).get(account.regId);
      if (existing !== undefined) throw idTaken(existing);
      const hash = await defaultHash();
      const mustChange = await forcePasswordChange(db);
      try {
        const id = await withTransaction(db, (connection) => model.insert(connection, role, account, hash, mustChange));
        return model.find(role, id);
      } catch (error) {
        throw isDuplicate(error) ? idTaken(false) : error;
      }
    },

    async update(role, actor, id, body) {
      const current = await model.find(role, id);
      if (!current || current.deletedAt) throw notFound();
      const has = (key) => body && key in body;
      const columns = {};
      if (has('regId')) columns.reg_id = v.regId(body.regId);
      if (has('name')) columns.name = v.text(body.name, 'Name');
      if (role === 'student' && has('year')) columns.year = v.year(body.year);
      if (role === 'student' && (has('sectionId') || has('section'))) {
        // A year sent along with it must agree; otherwise the section brings its own.
        const year = has('section') ? (has('year') ? columns.year : current.year) : columns.year;
        const section = readSection(await model.sections(), body, year);
        columns.section_id = section?.id ?? null;
        if (section) columns.year = section.year;
      }
      if (has('active')) columns.active = v.bool(body.active, 'Active') ? 1 : 0;
      const contact = {
        email: has('email') ? v.email(body.email) : current.email,
        phone: has('phone') ? v.phone(body.phone) : current.phone,
      };
      const deactivating = current.active && columns.active === 0;
      if (columns.active === 0 && id === actor.id) throw new HttpError(409, 'self', 'You cannot deactivate your own account');
      // Changing your own ID would be confusing mid-session.
      if (columns.reg_id && columns.reg_id !== current.regId && id === actor.id) throw new HttpError(409, 'self', 'Ask another faculty member to change your ID');

      try {
        await withTransaction(db, async (connection) => {
          if (role === 'faculty' && deactivating) await keepOneFaculty(connection, actor, [id]);
          await model.update(connection, [id], columns);
          if (role === 'student') await moveStudents(connection, [id], columns);
          if (has('email') || has('phone')) await model.saveContact(connection, id, contact);
          if (deactivating) await model.revoke(connection, [id]);
        });
      } catch (error) {
        throw isDuplicate(error) ? idTaken(false) : error;
      }
      sessions.forget(id);
      return model.find(role, id);
    },

    /** What a bulk action would touch, without doing it. */
    async preview(role, actor, body) {
      const { action } = body ?? {};
      if (!ACTIONS.includes(action)) throw v.bad('Unknown action');
      const ids = v.idList(body.ids);
      const rows = await selection(role, actor, ids);
      const affected = rows.filter((row) => (action === 'restore' || action === 'purge' ? row.deletedAt : !row.deletedAt));
      const result = {
        count: affected.length,
        ignored: rows.length - affected.length,
        sample: affected.slice(0, 10).map(({ regId, name, year }) => ({ regId, name, year })),
      };
      const changes = body.changes;
      if (role === 'student' && action === 'update' && affected.length && changes && ('year' in changes || 'sectionId' in changes)) {
        // How many would leave their team, so it can be said before it happens.
        const columns = readChanges(role, changes, await model.sections());
        const sectionAfter = (row) => {
          if ('section_id' in columns) return columns.section_id;
          return row.year === columns.year ? row.sectionId : null;
        };
        const members = await teamsOf(db, affected.map((person) => person.id));
        result.leaving = members.filter((row) => row.teamSectionId !== null && sectionAfter(row) !== row.teamSectionId).length;
      }
      if (action === 'purge' && affected.length) Object.assign(result, await model.footprint(affected.map((row) => row.id)));
      return result;
    },

    async bulk(role, actor, body) {
      const { action, confirm } = body ?? {};
      if (!ACTIONS.includes(action)) throw v.bad('Unknown action');
      const rows = await selection(role, actor, v.idList(body.ids));
      const wanted = action === 'restore' || action === 'purge';
      const ids = rows.filter((row) => Boolean(row.deletedAt) === wanted).map((row) => row.id);
      if (!ids.length) throw v.bad(wanted ? 'None of these accounts is deleted' : 'These accounts are deleted. Restore them first.');
      if (action === 'purge' && confirm !== 'DELETE') throw v.bad('Type DELETE to erase these accounts forever');

      const columns = action === 'update' ? readChanges(role, body.changes, await model.sections()) : null;
      const hash = action === 'reset' ? await defaultHash() : null;
      const mustChange = action === 'reset' && (await forcePasswordChange(db));

      let leftTeams = 0;
      await withTransaction(db, async (connection) => {
        const removes = action === 'delete' || action === 'purge' || columns?.active === 0;
        if (role === 'faculty' && removes) await keepOneFaculty(connection, actor, ids);
        if (action === 'update') {
          await model.update(connection, ids, columns);
          if (role === 'student') leftTeams = await moveStudents(connection, ids, columns);
        }
        if (action === 'delete') await model.softDelete(connection, ids);
        if (action === 'restore') {
          await model.update(connection, ids, { deleted_at: null });
          // Their section may have gone while they were away.
          if (role === 'student') await settleTeams(connection, ids);
        }
        if (action === 'reset') await model.update(connection, ids, { password_hash: hash, must_change_password: mustChange ? 1 : 0 });
        if (action === 'delete' || action === 'reset' || columns?.active === 0) await model.revoke(connection, ids);
        if (action === 'purge') await model.purge(connection, ids);
      });
      forgetAll(ids);
      return { done: ids.length, ignored: rows.length - ids.length, leftTeams };
    },

    /**
     * Rows come from the spreadsheet the browser read, after the faculty member has picked
     * and corrected them. Good rows are created; the rest get a reason.
     * With dryRun nothing is written.
     */
    async upload(role, body) {
      const rows = body?.rows;
      if (!Array.isArray(rows) || rows.length === 0) throw v.bad('Select at least one row');
      if (rows.length > MAX_UPLOAD_ROWS) throw v.bad(`Upload at most ${MAX_UPLOAD_ROWS} rows at a time`);

      const skipped = [];
      const good = [];
      const seen = new Set();
      const sections = await model.sections();
      rows.forEach((raw, index) => {
        // Row 1 of the sheet is the heading row.
        const line = Number.isInteger(raw?.row) ? raw.row : index + 2;
        try {
          const account = readNew(role, raw, sections);
          if (seen.has(account.regId)) throw v.bad('This ID appears twice in the file');
          seen.add(account.regId);
          good.push({ line, account });
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          skipped.push({ row: line, regId: String(raw?.regId ?? '').slice(0, 24), reason: error.message });
        }
      });

      const taken = await model.taken(good.map((item) => item.account.regId));
      const fresh = good.filter(({ line, account }) => {
        if (!taken.has(account.regId)) return true;
        skipped.push({ row: line, regId: account.regId, reason: idTaken(taken.get(account.regId)).message });
        return false;
      });

      let accounts = [];
      if (fresh.length && body.dryRun !== true) {
        const hash = await defaultHash();
        const mustChange = await forcePasswordChange(db);
        await withTransaction(db, async (connection) => {
          accounts = [];
          for (const { line, account } of fresh) {
            try {
              const id = await model.insert(connection, role, account, hash, mustChange);
              accounts.push({ row: line, id, ...account });
            } catch (error) {
              if (!isDuplicate(error)) throw error;
              skipped.push({ row: line, regId: account.regId, reason: 'That ID is already in use' });
            }
          }
        });
      }
      skipped.sort((a, b) => a.row - b.row);
      return { ready: fresh.length, created: accounts.length, accounts, skipped };
    },
  };
}
