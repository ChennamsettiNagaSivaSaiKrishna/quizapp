// /labs is faculty only; /lab is for students. Both are role-guarded where mounted.
import express, { Router } from 'express';
import * as v from '../../lib/validate.js';
import { SHOT_BYTES, SHOTS_MAX } from '../coding/rules.js';

const sendPicture = async (req, res, labs) => {
  const picture = await labs.picture(req.user, v.id(req.params.id, 'Screenshot'));
  res.type(picture.mime).sendFile(picture.path, { dotfiles: 'allow', cacheControl: false });
};

export function labRoutes(labs) {
  const router = Router();
  const id = (req) => v.id(req.params.id, 'Lab');
  const work = (req) => v.id(req.params.workId, 'Work');
  router.get('/', async (req, res) => res.json(await labs.list()));
  router.post('/', async (req, res) => res.status(201).json(await labs.create(req.user, req.body)));
  router.get('/report', async (req, res) => res.json(await labs.report(req.query)));
  router.get('/shots/:id', (req, res) => sendPicture(req, res, labs));
  router.post('/works/:workId/marks', async (req, res) => {
    await labs.mark(req.user.id, work(req), req.body);
    res.status(204).end();
  });
  router.post('/works/:workId/back', async (req, res) => {
    await labs.sendBack(req.user.id, work(req), req.body);
    res.status(204).end();
  });
  router.get('/:id', async (req, res) => res.json(await labs.detail(id(req))));
  router.patch('/:id', async (req, res) => res.json(await labs.change(id(req), req.body)));
  router.delete('/:id', async (req, res) => {
    await labs.remove(id(req));
    res.status(204).end();
  });
  router.post('/:id/extend', async (req, res) => res.json(await labs.extend(id(req), req.body)));
  router.get('/:id/board', async (req, res) => res.json(await labs.board(id(req))));
  router.get('/:id/students/:userId', async (req, res) => res.json(await labs.studentWork(id(req), v.id(req.params.userId, 'Student'))));
  return router;
}

export function myLabRoutes(labs) {
  const router = Router();
  // Pictures come as base64 inside the request, so these routes take a larger body.
  const pictures = express.json({ limit: Math.ceil((SHOT_BYTES * SHOTS_MAX * 4) / 3) + 16 * 1024 });
  const lab = (req) => v.id(req.params.id, 'Lab');
  router.get('/', async (req, res) => res.json(await labs.mine(req.user)));
  router.get('/shots/:id', (req, res) => sendPicture(req, res, labs));
  router.post('/:id/problems/:problemId', pictures, async (req, res) => {
    await labs.sendProblem(req.user, lab(req), v.id(req.params.problemId, 'Problem'), req.body);
    res.json(await labs.mine(req.user));
  });
  router.post('/:id/extra', pictures, async (req, res) => {
    await labs.sendExtra(req.user, lab(req), req.body);
    res.json(await labs.mine(req.user));
  });
  return router;
}
