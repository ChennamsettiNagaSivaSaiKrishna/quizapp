// /achievements is for students. /leaderboard answers both roles, each in its own way.
import { Router } from 'express';
import * as v from '../../lib/validate.js';

export function achievementRoutes(rewards) {
  const router = Router();
  router.get('/', async (req, res) => res.json(await rewards.achievements(req.user)));
  router.post('/seen', async (req, res) => {
    await rewards.markSeen(req.user);
    res.status(204).end();
  });
  router.put('/shown', async (req, res) => res.json(await rewards.show(req.user, req.body)));
  return router;
}

export function leaderboardRoutes(rewards, requireRole) {
  const router = Router();
  router.get('/', async (req, res) =>
    res.json(req.user.role === 'faculty' ? await rewards.standings(req.query) : await rewards.leaderboard(req.user, req.query)));
  router.get('/teams', requireRole('student'), async (req, res) => res.json(await rewards.teamBoard(req.user, req.query)));
  return router;
}

/** Under /my-quizzes (students). */
export function quizRankingRoutes(rewards) {
  const router = Router();
  router.get('/:id/ranking', async (req, res) => res.json(await rewards.quizRanking(req.user, v.id(req.params.id, 'Quiz'), req.query)));
  return router;
}
