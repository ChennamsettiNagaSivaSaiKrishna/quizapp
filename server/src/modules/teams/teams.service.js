// Teams: faculty make them, the lead and faculty run them, members move their own work.
// Every permission is decided here. A student who is not in a team cannot tell that it exists.
import { HttpError } from '../../lib/httpError.js';
import { sectionLabel } from '../classes/placement.js';
import { fromJson, isDuplicate, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { dayOf } from '../rewards/rules.js';
import { STALE_DAYS } from './learning.rules.js';
import {
  isOverdue, longText, MAX_COMMENTS, MAX_MEMBERS, MAX_MILESTONES, MAX_TASKS, MAX_UPLOAD_ROWS, movesFrom, readMilestone, readTask, readTeam, STATUSES,
} from './rules.js';

const notFound = (what = 'Team') => new HttpError(404, 'not_found', `${what} not found`);
const forbidden = (message) => new HttpError(403, 'forbidden', message);
const conflict = (message) => new HttpError(409, 'conflict', message);
const YES = new Set(['yes', 'y', 'true', '1', 'lead']);

/** How much of a set of tasks is done, late or stuck. */
function tally(tasks, today) {
  return {
    total: tasks.length,
    done: tasks.filter((task) => task.status === 'done').length,
    review: tasks.filter((task) => task.status === 'review').length,
    overdue: tasks.filter((task) => isOverdue(task, today)).length,
    blocked: tasks.filter((task) => task.blocked).length,
  };
}

export function teamsService({ config, db, model, access, learning, learningModel }) {
  const today = () => dayOf(new Date(), config.timeZone);

  async function managing(user, teamId) {
    const seen = await access(user, teamId);
    if (!seen.manage) throw forbidden('Only the team lead or faculty can do that');
    return seen;
  }

  const shape = (task, user, seen, memberIds, day) => {
    const owner = task.assigneeId === user.id;
    const moves = movesFrom(task.status, { owner, manage: seen.manage });
    return {
      id: task.id,
      title: task.title,
      milestoneId: task.milestoneId,
      // Someone who has left the team no longer holds the task, though their name stays on finished work.
      assigneeId: memberIds.has(task.assigneeId) ? task.assigneeId : null,
      assigneeName: task.assigneeName ?? null,
      priority: task.priority,
      due: task.due,
      status: task.status,
      overdue: isOverdue(task, day),
      blocked: task.blocked,
      sentAt: task.sentAt,
      doneAt: task.doneAt,
      comments: task.comments,
      mine: owner,
      moves,
    };
  };

  async function workspace(user, teamId) {
    const seen = await access(user, teamId);
    const day = today();
    const [people, tasks, milestones] = await Promise.all([model.members(teamId), model.tasks(teamId), model.milestones(teamId)]);
    const memberIds = new Set(people.map((person) => person.id));
    const { forMember, ...learned } = await learning.sections(teamId, user, seen, people);
    return {
      team: {
        id: seen.team.id,
        name: seen.team.name,
        project: seen.team.project,
        leadId: memberIds.has(seen.team.leadId) ? seen.team.leadId : null,
        section: seen.team.sectionId ? { id: seen.team.sectionId, label: sectionLabel(seen.team.year, seen.team.section) } : null,
      },
      you: { id: user.id, role: seen.role, manage: seen.manage },
      today: day,
      progress: tally(tasks, day),
      ...learned,
      members: people.map((person) => ({
        id: person.id,
        name: person.name,
        regId: person.regId,
        year: person.year,
        avatar: fromJson(person.avatar) ?? null,
        lead: person.id === seen.team.leadId,
        ...tally(tasks.filter((task) => task.assigneeId === person.id), day),
        ...forMember(person.id),
      })),
      milestones: milestones.map((milestone) => {
        const own = tasks.filter((task) => task.milestoneId === milestone.id);
        return { ...milestone, total: own.length, done: own.filter((task) => task.status === 'done').length };
      }),
      tasks: tasks.map((task) => shape(task, user, seen, memberIds, day)),
    };
  }

  /** Everyone named must be a student who is free to join this team. */
  async function checkMembers(connection, memberIds, teamId = null) {
    const found = await model.studentsByIds(connection, memberIds);
    if (found.length !== memberIds.length) throw v.bad('Only students can be team members');
    const elsewhere = found.find((student) => student.teamId && student.teamId !== teamId);
    if (elsewhere) throw conflict(`${elsewhere.name} is already in ${elsewhere.teamName}`);
    return found;
  }

  /**
   * The section a team with these members belongs to. All of them must be in it. A team without a section
   * is possible only before sections are set up, or for an older team that only keeps or loses members.
   */
  async function sectionOfTeam(students, wanted, current = null) {
    const sections = await model.sections();
    const named = (id) => {
      const section = sections.find((item) => item.id === id);
      return section ? sectionLabel(section.year, section.name) : 'no section';
    };
    if (wanted !== null && !sections.some((item) => item.id === wanted)) throw v.bad('That section no longer exists');
    const target = wanted ?? current?.sectionId ?? students.find((student) => student.sectionId)?.sectionId ?? null;
    const olderTeamUntouched = current && current.sectionId === null && wanted === null && students.every((student) => current.memberIds.has(student.id));
    if (target === null) {
      if (sections.length && !olderTeamUntouched) throw v.bad('Put these students in a section first, under Classes');
      return null;
    }
    const outside = students.find((student) => student.sectionId !== target);
    if (!outside) return target;
    if (olderTeamUntouched) return null;
    throw v.bad(`${outside.name} is in ${named(outside.sectionId)}, not ${named(target)}. A team's members are all from one section.`);
  }

  const clash = (error) => {
    if (!isDuplicate(error)) return error;
    return conflict(String(error.message).includes('uq_teams_name') ? 'A team with that name already exists' : 'One of these students has just joined another team');
  };

  /** A task's owner and milestone must belong to this team. */
  async function checkTask(teamId, task) {
    if (task.assigneeId && !(await model.members(teamId)).some((person) => person.id === task.assigneeId)) throw v.bad('Choose a member of this team');
    if (task.milestoneId && !(await model.milestones(teamId)).some((item) => item.id === task.milestoneId)) throw v.bad('Choose a milestone of this team');
  }

  async function taskIn(teamId, taskId) {
    const task = await model.task(teamId, taskId);
    if (!task) throw notFound('Task');
    return task;
  }

  async function taskDetail(user, teamId, taskId) {
    const seen = await access(user, teamId);
    const task = await taskIn(teamId, taskId);
    const [people, comments] = await Promise.all([model.members(teamId), model.comments(taskId)]);
    return {
      ...shape({ ...task, comments: comments.length }, user, seen, new Set(people.map((person) => person.id)), today()),
      details: task.details,
      submitNote: task.submitNote,
      createdByName: task.createdByName,
      manage: seen.manage,
      thread: comments.map((c) => ({ id: c.id, kind: c.kind, body: c.body, at: c.at, name: c.name ?? 'Someone who has left', faculty: c.role === 'faculty', mine: c.userId === user.id })),
    };
  }

  return {
    workspace,

    async mine(user) {
      const teamId = await model.teamOf(user.id);
      return teamId ? workspace(user, teamId) : { team: null };
    },

    /* ---------- Faculty: the teams themselves ---------- */
    async list() {
      const day = today();
      const [teams, people, tasks, unassigned, posted, sections] = await Promise.all([
        model.all(), model.members(), model.tasks(), model.studentsWithoutTeam(), learningModel.lastUpdates(), model.sections(),
      ]);
      /** How long since anyone in the team posted, and whether that is too long. */
      const quiet = (team) => {
        const latest = posted.filter((item) => item.teamId === team.id).reduce((last, item) => (!last || item.at > last ? item.at : last), null);
        const days = learning.daysSince(latest ?? team.createdAt, day);
        return { updatedDaysAgo: latest ? days : null, quietDays: days > STALE_DAYS ? days : null };
      };
      return {
        items: teams.map((team) => ({
          id: team.id,
          name: team.name,
          project: team.project,
          section: team.sectionId ? { id: team.sectionId, year: team.year, name: team.section } : null,
          lead: team.leadName ? { id: team.leadId, name: team.leadName } : null,
          members: people.filter((person) => person.teamId === team.id).length,
          ...tally(tasks.filter((task) => task.teamId === team.id), day),
          ...quiet(team),
        })),
        students: people.length,
        unassigned,
        sections: sections.sort((a, b) => a.year - b.year || a.name.localeCompare(b.name)),
        maxMembers: MAX_MEMBERS,
      };
    },

    async candidates(query) {
      const search = typeof query?.search === 'string' ? query.search.trim().slice(0, 60) : '';
      const sectionId = v.optionalId(query?.section, 'Section');
      return { items: await model.candidates(search, 100, sectionId) };
    },

    /** One row per member, for the faculty's file. */
    async report() {
      const day = today();
      const [teams, people, tasks, learners, posted] = await Promise.all([
        model.all(), model.members(), model.tasks(), learningModel.learners(), learningModel.lastUpdates(),
      ]);
      return {
        rows: teams.flatMap((team) => people.filter((person) => person.teamId === team.id).map((person) => {
          const topics = learners.filter((l) => l.teamId === team.id && l.userId === person.id);
          const latest = posted.find((item) => item.teamId === team.id && item.userId === person.id)?.at;
          return {
            team: team.name,
            project: team.project,
            section: team.section ?? '',
            regId: person.regId,
            name: person.name,
            year: person.year,
            lead: person.id === team.leadId,
            ...tally(tasks.filter((task) => task.teamId === team.id && task.assigneeId === person.id), day),
            topics: topics.length,
            learnt: topics.filter((l) => l.learntAt).length,
            lastUpdate: latest ? dayOf(latest, config.timeZone) : null,
          };
        })),
      };
    },

    async create(user, body) {
      const team = readTeam(body);
      const wanted = v.optionalId(body?.sectionId, 'Section');
      try {
        const id = await withTransaction(db, async (connection) => {
          const students = await checkMembers(connection, team.memberIds);
          team.sectionId = await sectionOfTeam(students, wanted);
          const teamId = await model.insert(connection, team, user.id);
          await model.setMembers(connection, teamId, team.memberIds);
          return teamId;
        });
        return workspace(user, id);
      } catch (error) {
        throw clash(error);
      }
    },

    async update(user, teamId, body) {
      const seen = await access(user, teamId);
      const team = readTeam(body);
      const wanted = v.optionalId(body?.sectionId, 'Section');
      const current = { sectionId: seen.team.sectionId, memberIds: new Set((await model.members(teamId)).map((person) => person.id)) };
      try {
        await withTransaction(db, async (connection) => {
          const students = await checkMembers(connection, team.memberIds, teamId);
          team.sectionId = await sectionOfTeam(students, wanted, current);
          await model.update(connection, teamId, team);
          await model.setMembers(connection, teamId, team.memberIds);
        });
      } catch (error) {
        throw clash(error);
      }
      return workspace(user, teamId);
    },

    async remove(teamId) {
      const files = await learning.storedNames(teamId);
      if (!(await model.remove(teamId))) throw notFound();
      await learning.unlink(files);
    },

    /**
     * Teams from a sheet, one row per member, after the faculty has picked and corrected the rows.
     * A team is made only if its rows name exactly one lead. With dryRun nothing is written.
     */
    async upload(user, body) {
      const rows = body?.rows;
      if (!Array.isArray(rows) || !rows.length) throw v.bad('Select at least one row');
      if (rows.length > MAX_UPLOAD_ROWS) throw v.bad(`Upload at most ${MAX_UPLOAD_ROWS} rows at a time`);

      const reasons = new Map(); // row number -> why
      const read = rows.map((raw, index) => {
        const line = Number.isInteger(raw?.row) ? raw.row : index + 2;
        try {
          return {
            line,
            team: v.text(raw?.team, 'Team name', { max: 80 }),
            project: v.text(raw?.project, 'Project', { max: 200, required: false }) ?? '',
            regId: v.regId(raw?.regId),
            lead: YES.has(String(raw?.lead ?? '').trim().toLowerCase()),
          };
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          reasons.set(line, error.message);
          return null;
        }
      }).filter(Boolean);

      const students = new Map((await model.studentsByRegIds([...new Set(read.map((row) => row.regId))])).map((s) => [s.regId.toUpperCase(), s]));
      const taken = new Set((await model.namesTaken([...new Set(read.map((row) => row.team))])).map((name) => name.toLowerCase()));
      const seen = new Set();
      const good = [];
      for (const row of read) {
        const student = students.get(row.regId);
        let reason = '';
        if (!student) reason = 'No student with this roll number';
        else if (!student.active) reason = 'This student is switched off';
        else if (student.teamId) reason = `Already in ${student.teamName}`;
        else if (seen.has(row.regId)) reason = 'This student appears twice in the file';
        else if (taken.has(row.team.toLowerCase())) reason = 'A team with this name already exists';
        seen.add(row.regId);
        if (reason) reasons.set(row.line, reason);
        else good.push({ ...row, userId: student.id, sectionId: student.sectionId });
      }

      // Whole-team rules, over the rows that passed on their own.
      const groups = new Map();
      for (const row of good) {
        const key = row.team.toLowerCase();
        if (!groups.has(key)) groups.set(key, { name: row.team, project: '', rows: [] });
        const group = groups.get(key);
        group.project ||= row.project;
        group.rows.push(row);
      }
      const ready = [];
      const sectionsUsed = (await model.sections()).length > 0;
      for (const group of groups.values()) {
        const leads = group.rows.filter((row) => row.lead);
        const sections = new Set(group.rows.map((row) => row.sectionId));
        const reason = leads.length === 0 ? 'Mark one member of this team as lead'
          : leads.length > 1 ? 'This team has more than one lead'
            : group.rows.length > MAX_MEMBERS ? `A team can have at most ${MAX_MEMBERS} members`
              : sections.size > 1 ? 'Members of this team are in different sections'
                : sectionsUsed && sections.has(null) ? 'Put these students in a section first' : '';
        if (reason) group.rows.forEach((row) => reasons.set(row.line, reason));
        else ready.push({ name: group.name, project: group.project, sectionId: [...sections][0], leadId: leads[0].userId, memberIds: group.rows.map((row) => row.userId), lines: group.rows.map((row) => row.line) });
      }

      const createdRows = [];
      if (body.dryRun !== true && ready.length) {
        try {
          await withTransaction(db, async (connection) => {
            createdRows.length = 0;
            for (const team of ready) {
              const id = await model.insert(connection, team, user.id);
              await model.setMembers(connection, id, team.memberIds);
              createdRows.push(...team.lines);
            }
          });
        } catch (error) {
          throw clash(error);
        }
      }
      return {
        teams: ready.length,
        ready: ready.flatMap((team) => team.lines),
        created: createdRows,
        skipped: [...reasons].map(([row, reason]) => ({ row, reason })).sort((a, b) => a.row - b.row),
      };
    },

    /**
     * Faculty only: many tasks from a sheet, for one team or several. `rows` of
     * { row, team, title, regId, due, priority, details, milestone }. With `teamId` (opened from a team)
     * a blank team means that one and other teams are refused. With dryRun nothing is written.
     */
    async uploadTasks(user, body) {
      const rows = body?.rows;
      if (!Array.isArray(rows) || !rows.length) throw v.bad('Select at least one row');
      if (rows.length > MAX_UPLOAD_ROWS) throw v.bad(`Upload at most ${MAX_UPLOAD_ROWS} rows at a time`);
      const only = v.optionalId(body.teamId, 'Team');

      const [teams, people, tasks] = await Promise.all([model.all(), model.members(), model.tasks()]);
      const lower = (text) => String(text ?? '').trim().toLowerCase();
      const byName = new Map(teams.map((team) => [lower(team.name), team]));
      const home = only === null ? null : teams.find((team) => team.id === only);
      if (only !== null && !home) throw notFound();
      // One member, or nobody, has a task of one name once.
      const mark = (teamId, title, assigneeId) => `${teamId}|${lower(title)}|${assigneeId ?? ''}`;
      const held = new Set(tasks.map((task) => mark(task.teamId, task.title, task.assigneeId)));
      const counts = new Map();
      for (const task of tasks) counts.set(task.teamId, (counts.get(task.teamId) ?? 0) + 1);
      const milestones = new Map(); // team id -> its milestones, read once

      const inFile = new Map(); // mark -> the row that had it first
      const ready = [];
      const skipped = [];
      for (const [index, raw] of rows.entries()) {
        const line = Number.isInteger(raw?.row) ? raw.row : index + 2;
        try {
          const name = v.text(raw?.team, 'Team', { max: 80, required: !home });
          const team = name ? byName.get(lower(name)) : home;
          if (!team) throw v.bad('No team with this name');
          if (home && team.id !== home.id) throw v.bad('This row is for another team. Upload it from the Teams page.');
          const task = readTask({
            title: raw?.title,
            details: raw?.details,
            due: String(raw?.due ?? '').trim(),
            priority: lower(raw?.priority) || 'normal',
          });
          let assignee = null;
          if (lower(raw?.regId)) {
            assignee = people.find((person) => person.teamId === team.id && lower(person.regId) === lower(raw.regId));
            if (!assignee) throw v.bad(`${String(raw.regId).trim().toUpperCase().slice(0, 24)} is not in ${team.name}`);
            task.assigneeId = assignee.id;
          }
          if (lower(raw?.milestone)) {
            if (!milestones.has(team.id)) milestones.set(team.id, await model.milestones(team.id));
            const milestone = milestones.get(team.id).find((item) => lower(item.title) === lower(raw.milestone));
            if (!milestone) throw v.bad(`${team.name} has no milestone of this name`);
            task.milestoneId = milestone.id;
          }
          const key = mark(team.id, task.title, task.assigneeId);
          if (held.has(key)) throw conflict('This task is already there');
          if (inFile.has(key)) throw conflict(`The same task as row ${inFile.get(key)}`);
          if ((counts.get(team.id) ?? 0) >= MAX_TASKS) throw conflict(`A team can have at most ${MAX_TASKS} tasks`);
          counts.set(team.id, (counts.get(team.id) ?? 0) + 1);
          inFile.set(key, line);
          ready.push({ line, team, task, assignee });
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          skipped.push({ row: line, reason: error.message });
        }
      }

      if (body.dryRun !== true && ready.length) {
        await withTransaction(db, async (connection) => {
          for (const { team, task } of ready) await model.insertTask(team.id, task, user.id, connection);
        });
      }
      return {
        created: body.dryRun === true ? 0 : ready.length,
        ready: ready.map(({ line, team, task, assignee }) => ({
          row: line, team: team.name, title: task.title, assignee: assignee?.name ?? null, due: task.due, priority: task.priority,
        })),
        skipped,
      };
    },

    /* ---------- Tasks ---------- */
    task: taskDetail,

    async addTask(user, teamId, body) {
      await managing(user, teamId);
      const task = readTask(body);
      await checkTask(teamId, task);
      if ((await model.countTasks(teamId)) >= MAX_TASKS) throw conflict(`A team can have at most ${MAX_TASKS} tasks`);
      const id = await model.insertTask(teamId, task, user.id);
      return taskDetail(user, teamId, id);
    },

    async editTask(user, teamId, taskId, body) {
      await managing(user, teamId);
      const before = await taskIn(teamId, taskId);
      const task = readTask(body);
      const newOwner = task.assigneeId !== before.assigneeId;
      // A finished task may keep the name of someone who has since left.
      await checkTask(teamId, newOwner ? task : { ...task, assigneeId: null });
      await model.updateTask(taskId, task, newOwner);
      return taskDetail(user, teamId, taskId);
    },

    async removeTask(user, teamId, taskId) {
      await managing(user, teamId);
      await taskIn(teamId, taskId);
      await model.removeTask(taskId);
    },

    async move(user, teamId, taskId, body) {
      const seen = await access(user, teamId);
      const task = await taskIn(teamId, taskId);
      const to = body?.to;
      if (!STATUSES.includes(to)) throw v.bad('Choose where the task goes');
      const owner = task.assigneeId === user.id;
      if (!movesFrom(task.status, { owner, manage: seen.manage }).includes(to)) {
        if (!owner && !seen.manage) throw forbidden('Only the person doing this task can move it');
        throw conflict(to === 'done' ? 'The task must be sent for review first' : 'The task cannot be moved there from where it is');
      }
      // Sending someone's work back needs a reason; taking your own back does not.
      const back = !owner && to === 'doing' && (task.status === 'review' || task.status === 'done');
      const note = longText(body?.note, back ? 'Reason' : 'Note', 1000, { required: back });
      await withTransaction(db, async (connection) => {
        if (!(await model.move(connection, taskId, task.status, to, { note, now: new Date() }))) throw conflict('This task has just changed. Reload and try again.');
        if (back) await model.comment(connection, taskId, user.id, note, 'back');
      });
      return taskDetail(user, teamId, taskId);
    },

    async block(user, teamId, taskId, body) {
      const seen = await access(user, teamId);
      const task = await taskIn(teamId, taskId);
      const reason = body?.reason === null ? null : v.text(body?.reason, 'What is blocking you', { max: 300 });
      const owner = task.assigneeId === user.id;
      if (reason !== null && !owner) throw forbidden('Only the person doing this task can mark it blocked');
      if (reason === null && !owner && !seen.manage) throw forbidden('Only the person doing this task, the lead or faculty can clear it');
      if (task.status !== 'todo' && task.status !== 'doing') throw conflict('Only unfinished work can be blocked');
      await withTransaction(db, async (connection) => {
        await model.block(connection, taskId, reason);
        if (reason !== null) await model.comment(connection, taskId, user.id, reason, 'blocked');
      });
      return taskDetail(user, teamId, taskId);
    },

    async comment(user, teamId, taskId, body) {
      await access(user, teamId);
      await taskIn(teamId, taskId);
      const text = longText(body?.body, 'Comment', 1000, { required: true });
      if ((await model.countComments(taskId)) >= MAX_COMMENTS) throw conflict('This task has too many comments');
      await model.comment(db, taskId, user.id, text);
      return taskDetail(user, teamId, taskId);
    },

    /* ---------- Milestones ---------- */
    async addMilestone(user, teamId, body) {
      await managing(user, teamId);
      const milestone = readMilestone(body);
      if ((await model.milestones(teamId)).length >= MAX_MILESTONES) throw conflict(`A team can have at most ${MAX_MILESTONES} milestones`);
      await model.insertMilestone(teamId, milestone);
      return workspace(user, teamId);
    },

    async editMilestone(user, teamId, milestoneId, body) {
      await managing(user, teamId);
      if (!(await model.updateMilestone(teamId, milestoneId, readMilestone(body)))) throw notFound('Milestone');
      return workspace(user, teamId);
    },

    async removeMilestone(user, teamId, milestoneId) {
      await managing(user, teamId);
      if (!(await model.removeMilestone(teamId, milestoneId))) throw notFound('Milestone');
      return workspace(user, teamId);
    },
  };
}
