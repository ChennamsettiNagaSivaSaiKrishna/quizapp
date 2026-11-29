// Faculty only (guarded where these routers are mounted).
import { Router } from 'express';
import * as v from '../../lib/validate.js';

/** Paths under /quizzes. Mounted before the quiz routes, so "live" is not read as an id. */
export function resultRoutes(results) {
  const router = Router();
  const id = (req) => v.id(req.params.id, 'Quiz');
  router.get('/live', async (req, res) => res.json(await results.overview()));
  router.get('/:id/people', async (req, res) => res.json(await results.people(id(req), req.query)));
  router.get('/:id/attempts', async (req, res) => res.json(await results.attempts(id(req), req.query)));
  router.post('/:id/grants', async (req, res) => res.json(await results.grant(id(req), req.body, req.user)));
  router.get('/:id/results', async (req, res) => res.json(await results.results(id(req))));
  return router;
}

export function reportRoutes(reports) {
  const router = Router();
  router.get('/quizzes', async (req, res) => res.json(await reports.options()));
  router.get('/', async (req, res) => res.json(await reports.build(req.query)));
  return router;
}
