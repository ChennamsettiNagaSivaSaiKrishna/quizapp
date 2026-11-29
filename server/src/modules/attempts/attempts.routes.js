// Students only (guarded where these routers are mounted).
import express, { Router } from 'express';
import * as v from '../../lib/validate.js';

export function myQuizRoutes(service) {
  const router = Router();
  const id = (req) => v.id(req.params.id, 'Quiz');
  router.get('/', async (req, res) => res.json(await service.list(req.user)));
  router.get('/:id', async (req, res) => res.json(await service.details(req.user, id(req))));
  router.post('/:id/start', async (req, res) => res.json(await service.start(req.user, id(req), req.body)));
  return router;
}

export function attemptRoutes(service) {
  const router = Router();
  const id = (req) => v.id(req.params.id, 'Attempt');
  // A long paper of typed answers is bigger than an ordinary request; parsed only after the role check.
  const paperJson = express.json({ limit: '256kb' });
  router.get('/:id', async (req, res) => res.json(await service.get(req.user, id(req))));
  router.put('/:id/state', paperJson, async (req, res) => res.json(await service.save(req.user, id(req), req.body)));
  router.post('/:id/ping', async (req, res) => res.json(await service.ping(req.user, id(req))));
  router.post('/:id/violation', async (req, res) => res.json(await service.violation(req.user, id(req), req.body)));
  router.post('/:id/submit', paperJson, async (req, res) => res.json(await service.submit(req.user, id(req), req.body)));
  router.get('/:id/report', async (req, res) => res.json(await service.report(req.user, id(req))));
  return router;
}
