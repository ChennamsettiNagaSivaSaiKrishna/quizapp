// /teams is faculty only, /my-team is for students, and /workspace answers both:
// what each person may do there is decided in the service.
import express, { Router } from 'express';
import * as v from '../../lib/validate.js';
import { FILE_BYTES } from './learning.rules.js';

export function teamRoutes(teams) {
  const router = Router();
  router.get('/', async (req, res) => res.json(await teams.list()));
  router.get('/students', async (req, res) => res.json(await teams.candidates(req.query)));
  router.get('/report', async (req, res) => res.json(await teams.report()));
  router.post('/', async (req, res) => res.status(201).json(await teams.create(req.user, req.body)));
  // A whole class of teams is bigger than ordinary requests; parsed only after the role check.
  router.post('/upload', express.json({ limit: '1mb' }), async (req, res) => res.json(await teams.upload(req.user, req.body)));
  // Tasks from a sheet are for faculty alone: this router is, so team leads cannot reach it.
  router.post('/tasks/upload', express.json({ limit: '2mb' }), async (req, res) => res.json(await teams.uploadTasks(req.user, req.body)));
  router.patch('/:id', async (req, res) => res.json(await teams.update(req.user, v.id(req.params.id, 'Team'), req.body)));
  router.delete('/:id', async (req, res) => {
    await teams.remove(v.id(req.params.id, 'Team'));
    res.status(204).end();
  });
  return router;
}

export function myTeamRoutes(teams) {
  const router = Router();
  router.get('/', async (req, res) => res.json(await teams.mine(req.user)));
  return router;
}

export function workspaceRoutes(teams, learning) {
  const router = Router();
  const team = (req) => v.id(req.params.teamId, 'Team');
  const task = (req) => v.id(req.params.taskId, 'Task');
  const milestone = (req) => v.id(req.params.milestoneId, 'Milestone');

  router.get('/:teamId', async (req, res) => res.json(await teams.workspace(req.user, team(req))));

  router.post('/:teamId/tasks', async (req, res) => res.status(201).json(await teams.addTask(req.user, team(req), req.body)));
  router.get('/:teamId/tasks/:taskId', async (req, res) => res.json(await teams.task(req.user, team(req), task(req))));
  router.patch('/:teamId/tasks/:taskId', async (req, res) => res.json(await teams.editTask(req.user, team(req), task(req), req.body)));
  router.delete('/:teamId/tasks/:taskId', async (req, res) => {
    await teams.removeTask(req.user, team(req), task(req));
    res.status(204).end();
  });
  router.post('/:teamId/tasks/:taskId/move', async (req, res) => res.json(await teams.move(req.user, team(req), task(req), req.body)));
  router.post('/:teamId/tasks/:taskId/block', async (req, res) => res.json(await teams.block(req.user, team(req), task(req), req.body)));
  router.post('/:teamId/tasks/:taskId/comments', async (req, res) => res.status(201).json(await teams.comment(req.user, team(req), task(req), req.body)));

  router.post('/:teamId/milestones', async (req, res) => res.status(201).json(await teams.addMilestone(req.user, team(req), req.body)));
  router.patch('/:teamId/milestones/:milestoneId', async (req, res) => res.json(await teams.editMilestone(req.user, team(req), milestone(req), req.body)));
  router.delete('/:teamId/milestones/:milestoneId', async (req, res) => res.json(await teams.removeMilestone(req.user, team(req), milestone(req))));

  // Topics, resources and updates answer with the whole team screen, ready to draw.
  const then = (status, work) => async (req, res) => {
    await work(req);
    res.status(status).json(await teams.workspace(req.user, team(req)));
  };
  const topic = (req) => v.id(req.params.topicId, 'Topic');
  const resource = (req) => v.id(req.params.resourceId, 'Resource');

  router.post('/:teamId/topics', then(201, (req) => learning.addTopic(req.user, team(req), req.body)));
  router.patch('/:teamId/topics/:topicId', then(200, (req) => learning.editTopic(req.user, team(req), topic(req), req.body)));
  router.delete('/:teamId/topics/:topicId', then(200, (req) => learning.removeTopic(req.user, team(req), topic(req))));
  router.post('/:teamId/topics/:topicId/learnt', then(200, (req) => learning.learnt(req.user, team(req), topic(req), req.body)));

  router.post('/:teamId/resources/link', then(201, (req) => learning.addLink(req.user, team(req), req.body)));
  // The file itself is the body; parsed only after the sign-in check.
  const upload = express.raw({ type: 'application/octet-stream', limit: FILE_BYTES + 1024 });
  router.post('/:teamId/resources/file', upload, then(201, (req) => learning.addFile(req.user, team(req), req.query, req.body)));
  router.get('/:teamId/resources/:resourceId/file', async (req, res) => {
    const file = await learning.file(req.user, team(req), resource(req));
    // Always saved to the device, never opened as a page of this site.
    res.attachment(file.name).type('application/octet-stream');
    res.sendFile(file.path, { dotfiles: 'allow', cacheControl: false });
  });
  router.patch('/:teamId/resources/:resourceId', then(200, (req) => learning.pin(req.user, team(req), resource(req), req.body)));
  router.delete('/:teamId/resources/:resourceId', then(200, (req) => learning.removeResource(req.user, team(req), resource(req))));

  router.put('/:teamId/update', then(200, (req) => learning.postUpdate(req.user, team(req), req.body)));
  return router;
}
