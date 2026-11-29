// Student routes sit under /attempts and faculty routes under /proctoring and /quizzes.
// Each is role-guarded where it is mounted.
import express, { Router } from 'express';
import * as v from '../../lib/validate.js';
import { PHOTO_BYTES } from './watch.service.js';

export function watchRoutes(watch) {
  const router = Router();
  const id = (req) => v.id(req.params.id, 'Attempt');
  router.post('/:id/event', async (req, res) => res.json(await watch.event(req.user, id(req), req.body)));
  // The picture itself is the body; parsed only after the role check.
  const picture = express.raw({ type: 'image/jpeg', limit: PHOTO_BYTES + 1024 });
  router.post('/:id/capture', picture, async (req, res) => res.json(await watch.capture(req.user, id(req), req.query.reason, req.body)));
  return router;
}

export function integrityRoutes(review) {
  const router = Router();
  router.get('/:id/integrity', async (req, res) => res.json(await review.integrity(v.id(req.params.id, 'Quiz'))));
  return router;
}

export function reviewRoutes(review) {
  const router = Router();
  router.get('/', async (req, res) => res.json(await review.overview()));
  router.get('/attempts/:id', async (req, res) => res.json(await review.attempt(v.id(req.params.id, 'Attempt'))));
  router.get('/photos/count', async (req, res) => res.json(await review.count(req.query)));
  router.get('/photos/:id', async (req, res) => {
    const file = await review.photo(v.id(req.params.id, 'Photo'));
    res.type('image/jpeg').sendFile(file, { dotfiles: 'allow', cacheControl: false });
  });
  router.get('/backup', async (req, res) => review.backup(req.query, res));
  router.post('/photos/clear', async (req, res) => res.json(await review.clear(req.body)));
  return router;
}
