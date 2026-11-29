// The parts of a team beyond its tasks: topics to learn, shared links and files, and weekly updates.
import { randomBytes } from 'node:crypto';
import { HttpError } from '../../lib/httpError.js';
import { fromJson, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { dayOf } from '../rewards/rules.js';
import {
  FILE_BYTES, MAX_RESOURCES, MAX_TOPICS, readFile, readTopic, readUpdate, TEAM_BYTES, webAddress, weekOf,
} from './learning.rules.js';
import { longText } from './rules.js';

const notFound = (what) => new HttpError(404, 'not_found', `${what} not found`);
const forbidden = (message) => new HttpError(403, 'forbidden', message);
const conflict = (message) => new HttpError(409, 'conflict', message);

/** Whole calendar days from one day to a later one. */
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function learningService({ config, db, model, teams, store, access, coding, codingModel }) {
  const today = () => dayOf(new Date(), config.timeZone);
  const daysSince = (moment, day = today()) => Math.max(0, daysBetween(dayOf(moment, config.timeZone), day));

  /** Files are a courtesy to the disk: failing to delete one must not undo the rest. */
  const unlink = (names) => store.remove(names.filter(Boolean)).catch((error) => console.error('could not remove a team file:', error.code || error.message));

  async function managing(user, teamId) {
    const seen = await access(user, teamId);
    if (!seen.manage) throw forbidden('Only the team lead or faculty can do that');
    return seen;
  }

  async function topicIn(teamId, topicId) {
    const topic = await model.topic(teamId, topicId);
    if (!topic) throw notFound('Topic');
    return topic;
  }

  async function resourceIn(teamId, resourceId) {
    const resource = await model.resource(teamId, resourceId);
    if (!resource) throw notFound('Resource');
    return resource;
  }

  async function checkTopic(teamId, topic) {
    const members = new Set((await teams.members(teamId)).map((person) => person.id));
    if (topic.learnerIds.some((id) => !members.has(id))) throw v.bad('Choose members of this team');
    if (topic.problemIds.length) {
      const listed = new Set((await codingModel.problems()).map((problem) => problem.id));
      if (topic.problemIds.some((id) => !listed.has(id))) throw v.bad('Choose problems from your faculty’s list');
    }
  }

  /** The topic's coding problems are assigned to its learners, so they show under Coding too. */
  async function link(connection, topicId, topic, userId) {
    await model.setTopicProblems(connection, topicId, topic.problemIds);
    for (const problemId of topic.problemIds) await codingModel.assign(connection, problemId, topic.learnerIds, userId, 'topic', topic.due);
  }

  /** Adds a resource under the team's limits, inside one transaction. */
  const addResource = (teamId, item, userId) => withTransaction(db, async (connection) => {
    const used = await model.usage(connection, teamId);
    if (used.count >= MAX_RESOURCES) throw conflict(`A team can keep at most ${MAX_RESOURCES} resources`);
    if (used.bytes + (item.bytes ?? 0) > TEAM_BYTES) throw conflict('The team has used its 25 MB for files. Remove a file first.');
    return model.insertResource(connection, teamId, item, userId);
  });

  return {
    daysSince,
    storedNames: (teamId) => model.storedNames(teamId),
    unlink,

    /** What the team's screen shows of all this. `members` are the current ones. */
    async sections(teamId, user, seen, members) {
      const day = today();
      const week = weekOf(day);
      const memberIds = new Set(members.map((person) => person.id));
      const [topics, learners, resources, updates, picked] = await Promise.all([
        model.topics(teamId), model.learners(teamId), model.resources(teamId), model.updates(teamId), model.topicProblems(teamId),
      ]);
      // The faculty's list is needed to show a topic's problems, and by whoever may change topics.
      const bank = picked.length || seen.manage ? await coding.bank() : [];
      const listed = new Map(bank.map((problem) => [problem.id, problem]));
      const solves = picked.length ? await codingModel.assignments({ userIds: [...memberIds] }) : [];

      const shapedTopics = topics.map((topic) => {
        // Someone who left stays only if they had written what they learnt.
        const own = learners.filter((l) => l.topicId === topic.id && (memberIds.has(l.userId) || l.learntAt));
        const current = own.filter((l) => memberIds.has(l.userId));
        const mine = own.find((l) => l.userId === user.id);
        return {
          id: topic.id,
          title: topic.title,
          details: topic.details,
          links: fromJson(topic.links) ?? [],
          due: topic.due,
          learners: own.map((l) => ({ id: l.userId, name: l.name, learnt: Boolean(l.learntAt), note: l.note, at: l.learntAt })),
          learnt: current.filter((l) => l.learntAt).length,
          total: current.length,
          mine: Boolean(mine),
          myNote: mine?.note ?? null,
          iLearnt: Boolean(mine?.learntAt),
          overdue: Boolean(topic.due) && topic.due < day && current.some((l) => !l.learntAt),
          problems: picked
            .filter((row) => row.topicId === topic.id && listed.has(row.problemId))
            .map(({ problemId }) => {
              const theirs = solves.filter((row) => row.problemId === problemId && current.some((l) => l.userId === row.userId));
              return {
                ...listed.get(problemId),
                solved: theirs.filter((row) => row.status === 'solved').length,
                of: theirs.length,
                mine: theirs.find((row) => row.userId === user.id)?.status ?? null,
              };
            }),
        };
      });

      return {
        week,
        topics: shapedTopics,
        bank: seen.manage ? bank : [],
        resources: resources.map((item) => ({
          id: item.id,
          kind: item.kind,
          title: item.title,
          url: item.url,
          fileName: item.fileName,
          bytes: item.bytes,
          pinned: Boolean(item.pinned),
          addedByName: item.addedByName ?? null,
          at: item.at,
          canRemove: seen.manage || item.addedBy === user.id,
        })),
        storage: { used: resources.reduce((sum, item) => sum + item.bytes, 0), limit: TEAM_BYTES, fileLimit: FILE_BYTES },
        updates: updates.map((item) => ({ ...item, mine: item.userId === user.id, thisWeek: item.week === week })),
        /** Added to each member's row. */
        forMember(userId) {
          const own = shapedTopics.flatMap((topic) => topic.learners.filter((l) => l.id === userId));
          const posted = updates.filter((item) => item.userId === userId);
          const latest = posted.reduce((last, item) => (!last || item.at > last ? item.at : last), null);
          return {
            topics: { learnt: own.filter((l) => l.learnt).length, total: own.length },
            updatedDaysAgo: latest ? daysSince(latest, day) : null,
            weekBlocked: posted.find((item) => item.week === week)?.blocked ?? null,
          };
        },
      };
    },

    /* ---------- Topics ---------- */
    async addTopic(user, teamId, body) {
      await managing(user, teamId);
      const topic = readTopic(body);
      await checkTopic(teamId, topic);
      if ((await model.countTopics(teamId)) >= MAX_TOPICS) throw conflict(`A team can have at most ${MAX_TOPICS} topics`);
      await withTransaction(db, async (connection) => {
        const id = await model.insertTopic(connection, teamId, topic, user.id);
        await model.setLearners(connection, id, topic.learnerIds);
        await link(connection, id, topic, user.id);
      });
    },

    async editTopic(user, teamId, topicId, body) {
      await managing(user, teamId);
      await topicIn(teamId, topicId);
      const topic = readTopic(body);
      await checkTopic(teamId, topic);
      await withTransaction(db, async (connection) => {
        await model.updateTopic(connection, topicId, topic);
        await model.setLearners(connection, topicId, topic.learnerIds);
        await link(connection, topicId, topic, user.id);
      });
    },

    async removeTopic(user, teamId, topicId) {
      await managing(user, teamId);
      await topicIn(teamId, topicId);
      await model.removeTopic(topicId);
    },

    /** Only the learner says they have learnt it, and what. */
    async learnt(user, teamId, topicId, body) {
      await access(user, teamId);
      await topicIn(teamId, topicId);
      const done = v.bool(body?.learnt, 'Learnt');
      const note = done ? longText(body?.note, 'What you learnt', 1000, { required: true }) : null;
      if (!(await model.setLearnt(topicId, user.id, done ? new Date() : null, note))) throw forbidden('This topic is not yours to learn');
    },

    /* ---------- Resources ---------- */
    async addLink(user, teamId, body) {
      await access(user, teamId);
      const url = webAddress(body?.url);
      const title = v.text(body?.title, 'Title', { max: 160, required: false }) ?? new URL(url).hostname;
      await addResource(teamId, { kind: 'link', title, url }, user.id);
    },

    async addFile(user, teamId, query, data) {
      await access(user, teamId);
      const file = readFile(query?.name, data);
      const title = v.text(query?.title, 'Title', { max: 160, required: false }) ?? file.fileName;
      // The name on disk is ours; what the person called it is only shown and used for downloading.
      const storedName = `${teamId}-${Date.now()}-${randomBytes(6).toString('hex')}.${file.ext}`;
      await store.write(storedName, data);
      try {
        await addResource(teamId, { kind: 'file', title, fileName: file.fileName, storedName, bytes: file.bytes }, user.id);
      } catch (error) {
        await unlink([storedName]);
        throw error;
      }
    },

    /** Where a file is and what to call it, for someone who may see the team. */
    async file(user, teamId, resourceId) {
      await access(user, teamId);
      const resource = await resourceIn(teamId, resourceId);
      if (resource.kind !== 'file' || !(await store.info(resource.storedName))) throw notFound('File');
      return { path: store.pathOf(resource.storedName), name: resource.fileName };
    },

    async pin(user, teamId, resourceId, body) {
      await managing(user, teamId);
      await resourceIn(teamId, resourceId);
      await model.pin(resourceId, v.bool(body?.pinned, 'Pinned'));
    },

    async removeResource(user, teamId, resourceId) {
      const seen = await access(user, teamId);
      const resource = await resourceIn(teamId, resourceId);
      if (!seen.manage && resource.addedBy !== user.id) throw forbidden('You can remove only what you added');
      await model.removeResource(resourceId);
      await unlink([resource.storedName]);
    },

    /* ---------- Weekly updates ---------- */
    async postUpdate(user, teamId, body) {
      const seen = await access(user, teamId);
      if (seen.role === 'faculty') throw forbidden('Updates are posted by team members');
      await model.saveUpdate(teamId, user.id, weekOf(today()), readUpdate(body), new Date());
    },
  };
}
