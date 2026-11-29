// Faculty only (guarded where this router is mounted).
import express, { Router } from 'express';
import * as v from '../../lib/validate.js';

export function quizRoutes({ quizzes, questions, results, erased }) {
  const router = Router();
  const id = (req) => v.id(req.params.id, 'Quiz');
  const qid = (req) => v.id(req.params.qid, 'Question');
  const none = (res) => res.status(204).end();

  router.get('/', async (req, res) => res.json(await results.addCounts(await quizzes.list(req.query, req.user))));
  router.get('/options', async (req, res) => res.json(await quizzes.options()));
  router.post('/resolve-students', async (req, res) => res.json(await quizzes.resolveStudents(req.body)));
  router.post('/', async (req, res) => res.status(201).json(await quizzes.create(req.body, req.user)));

  router.get('/:id', async (req, res) => res.json(await quizzes.get(id(req))));
  router.patch('/:id', async (req, res) => res.json(await quizzes.update(id(req), req.body)));
  router.delete('/:id', async (req, res) => {
    await quizzes.remove(id(req));
    none(res);
  });
  router.post('/:id/publish', async (req, res) => res.json(await quizzes.publish(id(req))));
  router.post('/:id/unpublish', async (req, res) => res.json(await quizzes.unpublish(id(req))));
  router.post('/:id/close', async (req, res) => res.json(await quizzes.close(id(req))));
  router.post('/:id/reopen', async (req, res) => res.json(await quizzes.reopen(id(req), req.body)));
  router.post('/:id/restore', async (req, res) => res.json(await quizzes.restore(id(req))));
  router.get('/:id/purge', async (req, res) => res.json(await quizzes.purgePreview(id(req))));
  router.post('/:id/purge', async (req, res) => {
    await quizzes.purge(id(req), req.body);
    await erased();
    none(res);
  });

  router.get('/:id/questions', async (req, res) => res.json(await questions.list(id(req))));
  router.post('/:id/questions', async (req, res) => res.status(201).json(await questions.add(id(req), req.body)));
  // A question bank is bigger than ordinary requests; parsed only after the role check.
  router.post('/:id/questions/upload', express.json({ limit: '2mb' }), async (req, res) => res.json(await questions.upload(id(req), req.body)));
  router.put('/:id/questions/order', async (req, res) => {
    await questions.reorder(id(req), req.body);
    none(res);
  });
  router.patch('/:id/questions/:qid', async (req, res) => res.json(await questions.update(id(req), qid(req), req.body)));
  router.delete('/:id/questions/:qid', async (req, res) => {
    await questions.remove(id(req), qid(req));
    none(res);
  });

  return router;
}
