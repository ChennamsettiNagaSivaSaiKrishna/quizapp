// What a student has earned and where they stand. Anonymous students are masked here, never in the browser.
import { HttpError } from '../../lib/httpError.js';
import { fromJson, paging, withTransaction } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';
import { statusOf } from '../attempts/clock.js';
import { sectionLabel } from '../classes/placement.js';
import { xpOptions } from '../quizzes/options.js';
import { addDays, badgeCounts, BADGES, dayOf, levelOf, MAX_SHOWN, rankTeams, streaks, tierFor, TIERS, TOPPER_TAKERS } from './rules.js';

export const PAGE_SIZE = 20;
const EXPORT_MAX = 5000;
const HEAT_DAYS = 52 * 7;

const searchOf = (value) => (typeof value === 'string' ? value.trim().slice(0, 60) : '');
const notFound = () => new HttpError(404, 'not_found', 'Student not found');

export function rewardsService({ config, db, model, exams, attempts }) {
  // One write per student per day, however often the app asks who they are.
  const seenToday = new Map();

  const today = () => dayOf(new Date(), config.timeZone);

  async function visit(userId) {
    const day = today();
    if (seenToday.get(userId) === day) return;
    await model.visit(userId, day);
    seenToday.set(userId, day);
  }

  /** Brings the student's badges up to date and returns them with what each still needs. */
  async function badges(userId, days) {
    const now = new Date();
    const [finished, topped] = await Promise.all([model.finished(userId), model.topped(userId, now, TOPPER_TAKERS)]);
    const counts = badgeCounts({ attempts: finished, bestStreak: streaks(days, today()).best, topped });
    let held = new Map((await model.badges(userId)).map((row) => [row.badge, row]));
    const due = BADGES.filter((badge) => tierFor(badge.steps, counts[badge.id]) > (held.get(badge.id)?.tier ?? 0));
    if (due.length) {
      for (const badge of due) await model.award(userId, badge.id, tierFor(badge.steps, counts[badge.id]), now);
      held = new Map((await model.badges(userId)).map((row) => [row.badge, row]));
    }
    return BADGES.map((badge) => {
      const row = held.get(badge.id);
      const tier = row?.tier ?? 0;
      return {
        id: badge.id,
        name: badge.name,
        how: badge.how,
        unit: badge.unit,
        tier,
        tierName: tier ? TIERS[tier - 1] : null,
        count: counts[badge.id],
        next: badge.steps[tier] ?? null,
        shown: Boolean(row?.shown),
        isNew: Boolean(row) && tier > row.seenTier,
      };
    });
  }

  /** What other students may see of someone: an anonymous student is only a place and a score. */
  function seenBy(viewerId, row, shown) {
    const mine = row.id === viewerId;
    if (row.anonymous && !mine) return { name: null, regId: null, year: null, avatar: null, badges: [], anonymous: true, me: false };
    return {
      name: row.name,
      regId: row.regId,
      year: row.year,
      avatar: fromJson(row.avatar) ?? null,
      badges: shown.get(row.id) ?? [],
      anonymous: row.anonymous,
      me: mine,
    };
  }

  async function shownFor(ids) {
    const rows = await model.shownBadges(ids);
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.userId)) map.set(row.userId, []);
      map.get(row.userId).push({ id: row.badge, tier: row.tier });
    }
    return map;
  }

  return {
    visit,

    async achievements(user) {
      await exams.settle(user.id);
      await visit(user.id);
      const rows = await model.days(user.id);
      const days = rows.map((row) => row.day);
      const [xp, list] = await Promise.all([model.xp(user.id), badges(user.id, days)]);
      const now = today();
      const from = addDays(now, -(HEAT_DAYS - 1));
      const me = await model.person(user.id);
      const among = { section: me.sectionId ? { sectionId: me.sectionId } : null, year: me.year ? { year: me.year } : null };
      const place = async (scope) => (scope && xp ? model.place(xp, scope) : null);
      // How many are ranked there at all: everyone with more than no XP.
      const ranked = async (scope) => (scope ? (await model.place(0, scope)) - 1 : null);
      return {
        xp,
        ...levelOf(xp),
        rank: { section: await place(among.section), year: await place(among.year) },
        ranked: { section: await ranked(among.section), year: await ranked(among.year) },
        year: me.year,
        streak: streaks(days, now),
        // Only the days with something on them; `hits` is 1 for a visit plus 1 for each quiz finished.
        activity: { from, today: now, days: rows.filter((row) => row.day >= from).map((row) => [row.day, row.hits]) },
        badges: list,
        // XP faculty gave or took by hand, with their reason.
        grants: await model.grants(user.id, 5),
        maxShown: MAX_SHOWN,
        tiers: TIERS,
      };
    },

    async markSeen(user) {
      await model.markSeen(user.id);
    },

    async show(user, body) {
      const picked = body?.badges;
      if (!Array.isArray(picked) || picked.some((id) => typeof id !== 'string')) throw v.bad('Choose badges to show');
      const wanted = [...new Set(picked)];
      if (wanted.length > MAX_SHOWN) throw v.bad(`Show at most ${MAX_SHOWN} badges`);
      const earned = new Set((await model.badges(user.id)).map((row) => row.badge));
      if (wanted.some((id) => !earned.has(id))) throw v.bad('You can only show badges you have earned');
      await withTransaction(db, (connection) => model.setShown(connection, user.id, wanted));
      return { shown: wanted };
    },

    /**
     * Teams of the student's own section or year, best average XP for each member first.
     * Only team names, sizes and totals are sent, never who earned what.
     */
    async teamBoard(user, query) {
      const me = await model.person(user.id);
      const scope = query?.scope !== 'year' && me.sectionId ? 'section' : me.year ? 'year' : null;
      const teams = scope ? await model.teams(user.id, scope === 'section' ? { sectionId: me.sectionId } : { year: me.year }) : [];
      return {
        scope,
        year: me.year,
        section: me.sectionId ? sectionLabel(me.sectionYear, me.section) : null,
        items: rankTeams(teams).map((team) => ({
          rank: team.rank, name: team.name, section: sectionLabel(team.year, team.section),
          members: team.members, total: team.total, average: Math.round(team.total / team.members), mine: team.mine,
        })),
      };
    },

    /**
     * The XP ranking as a student sees it: their section or their year, never everyone, with anonymous
     * students masked. A student in no year has no ranking.
     */
    async leaderboard(user, query) {
      const [xp, me] = await Promise.all([model.xp(user.id), model.person(user.id)]);
      const scope = query?.scope !== 'year' && me.sectionId ? 'section' : me.year ? 'year' : null;
      // Their own section or year, never one named in the request.
      const among = scope === 'section' ? { sectionId: me.sectionId } : scope === 'year' ? { year: me.year } : null;
      const { page, offset } = paging(query, { size: PAGE_SIZE, max: PAGE_SIZE });
      const { rows, total } = among ? await model.ranking({ ...among, limit: PAGE_SIZE, offset }) : { rows: [], total: 0 };
      const shown = await shownFor([...rows.map((row) => row.id), user.id]);
      const shape = (row, place, points) => ({ rank: place, xp: points, level: levelOf(points).level, solved: row.solved ?? 0, ...seenBy(user.id, row, shown) });
      return {
        scope,
        year: me.year,
        section: me.sectionId ? sectionLabel(me.sectionYear, me.section) : null,
        items: rows.map((row) => shape(row, row.place, row.xp)),
        me: shape(me, among && xp ? await model.place(xp, among) : null, xp),
        total,
        page,
        limit: PAGE_SIZE,
      };
    },

    /** Faculty see real names, can narrow by year, section or search, and take the whole list for a file. */
    async standings(query) {
      const year = v.year(query?.year);
      const sectionId = v.optionalId(query?.section, 'Section');
      const all = query?.all === '1';
      const { page, offset } = paging(query, { size: PAGE_SIZE, max: PAGE_SIZE });
      const { rows, total } = await model.ranking({ year, sectionId, search: searchOf(query?.search), limit: all ? EXPORT_MAX : PAGE_SIZE, offset: all ? 0 : offset });
      const shown = await shownFor(rows.map((row) => row.id));
      return {
        items: rows.map((row) => ({
          id: row.id, rank: row.place, regId: row.regId, name: row.name, year: row.year, section: row.section ?? null, xp: row.xp, level: levelOf(row.xp).level, solved: row.solved,
          avatar: fromJson(row.avatar) ?? null, badges: shown.get(row.id) ?? [], anonymous: row.anonymous,
        })),
        total,
        page: all ? 1 : page,
        limit: all ? EXPORT_MAX : PAGE_SIZE,
      };
    },

    /** Faculty: every team, best average XP for each member first, narrowed like the student ranking. */
    async teamStandings(query) {
      const teams = await model.allTeams({ year: v.year(query?.year), sectionId: v.optionalId(query?.section, 'Section'), search: searchOf(query?.search) });
      return {
        items: rankTeams(teams).map((team) => ({
          id: team.id, rank: team.rank, name: team.name, section: team.year ? sectionLabel(team.year, team.section) : null,
          members: team.members, total: team.total, average: Math.round(team.total / team.members), solved: team.solved,
        })),
      };
    },

    /** Faculty: one student in full. */
    async profile(userId) {
      const me = await model.person(userId);
      if (!me || me.role !== 'student') throw notFound();
      await exams.settle(userId);
      const [xp, rows, topics, last, finished, grants, options] = await Promise.all([
        model.xp(userId), model.days(userId), model.codingByTopic(userId), model.lastSolved(userId), model.finished(userId), model.grants(userId), xpOptions(db),
      ]);
      const now = today();
      const from = addDays(now, -(HEAT_DAYS - 1));
      const place = async (scope) => (scope && xp ? model.place(xp, scope) : null);
      const marks = finished.filter((a) => Number(a.total) > 0).map((a) => Number(a.score) / Number(a.total));
      return {
        id: me.id, name: me.name, regId: me.regId, year: me.year, section: me.sectionId ? sectionLabel(me.sectionYear, me.section) : null,
        team: me.team ?? null, avatar: fromJson(me.avatar) ?? null, anonymous: me.anonymous,
        xp, ...levelOf(xp),
        rank: { section: await place(me.sectionId ? { sectionId: me.sectionId } : null), year: await place(me.year ? { year: me.year } : null) },
        streak: streaks(rows.map((row) => row.day), now),
        activity: { from, today: now, days: rows.filter((row) => row.day >= from).map((row) => [row.day, row.hits]) },
        coding: { solved: me.solved, topics, last },
        quizzes: {
          taken: new Set(finished.map((a) => a.quizId)).size,
          average: marks.length ? Math.round((marks.reduce((a, b) => a + b, 0) / marks.length) * 100) : null,
          best: marks.length ? Math.round(Math.max(...marks) * 100) : null,
        },
        grants,
        customXp: options.customXp,
        xpMax: options.xpMax,
      };
    },

    /** Faculty give or take XP by hand, only while Custom XP is on, never more than the limit at once. */
    async grant(by, userId, body) {
      const options = await xpOptions(db);
      if (!options.customXp) throw new HttpError(403, 'forbidden', 'Custom XP is off in Settings');
      const xp = Number(body?.xp);
      if (!Number.isInteger(xp) || xp === 0 || Math.abs(xp) > options.xpMax) throw v.bad(`Give or take from 1 to ${options.xpMax} XP`);
      const reason = v.text(body?.reason, 'Reason', { max: 200 });
      const me = await model.person(userId);
      if (!me || me.role !== 'student') throw notFound();
      await withTransaction(db, (connection) => model.grant(connection, { userId, xp, reason, by: by.id, now: new Date() }));
      return { xp: await model.xp(userId), grants: await model.grants(userId) };
    },

    /** One quiz's ranking, once it has closed, if the faculty allowed it. */
    async quizRanking(user, quizId, query) {
      await exams.settleExpired(quizId);
      const quiz = await attempts.quizFor(user.id, quizId);
      if (!quiz || quiz.deletedAt || (!quiz.inAudience && !(await attempts.attemptsOf(user.id, quizId)).length)) {
        throw new HttpError(404, 'not_found', 'Quiz not found');
      }
      if (!quiz.showLeaderboard) throw new HttpError(403, 'forbidden', 'The ranking is not shown for this quiz');
      if (statusOf(quiz, Date.now()) !== 'closed') throw new HttpError(409, 'later', 'The ranking opens when the quiz closes');
      const ranked = await model.quizRanking(quizId);
      const { page, offset } = paging(query, { size: PAGE_SIZE, max: PAGE_SIZE });
      const mine = ranked.findIndex((row) => row.id === user.id);
      const slice = ranked.slice(offset, offset + PAGE_SIZE);
      const shown = await shownFor([...slice.map((row) => row.id), user.id]);
      const shape = (row, place) => ({ rank: place, score: row.score, total: row.total, timeSec: Math.round(Number(row.micros) / 1e6), ...seenBy(user.id, row, shown) });
      return {
        quiz: { id: quiz.id, title: quiz.title, subject: quiz.subject },
        items: slice.map((row, i) => shape(row, offset + i + 1)),
        me: mine < 0 ? null : shape(ranked[mine], mine + 1),
        total: ranked.length,
        page,
        limit: PAGE_SIZE,
      };
    },
  };
}
