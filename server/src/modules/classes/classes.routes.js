// /classes is faculty only (see app.js).
import { Router } from 'express';
import * as v from '../../lib/validate.js';

export function classesRoutes(classes) {
  const router = Router();
  const section = (req) => v.id(req.params.id, 'Section');

  router.get('/', async (req, res) => res.json(await classes.overview()));
  router.get('/sections', async (req, res) => res.json(await classes.choices()));
  router.put('/years/:year', async (req, res) => res.json(await classes.setTerm(req.params.year, req.body)));
  router.post('/years/:year/move-up', async (req, res) => res.json(await classes.moveUp(req.params.year, req.body)));
  router.post('/sections', async (req, res) => res.status(201).json(await classes.add(req.body)));
  router.get('/sections/:id', async (req, res) => res.json(await classes.detail(section(req))));
  router.patch('/sections/:id', async (req, res) => res.json(await classes.rename(section(req), req.body)));
  router.delete('/sections/:id', async (req, res) => {
    await classes.remove(section(req));
    res.status(204).end();
  });
  router.get('/sections/:id/candidates', async (req, res) => res.json(await classes.candidates(section(req), req.query)));
  router.post('/sections/:id/students', async (req, res) => res.json(await classes.addStudents(section(req), req.body)));
  router.delete('/sections/:id/students/:studentId', async (req, res) => {
    res.json(await classes.removeStudent(section(req), v.id(req.params.studentId, 'Student')));
  });
  return router;
}
