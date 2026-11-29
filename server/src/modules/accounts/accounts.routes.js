// The same routes serve /students and /faculty; `role` fixes which accounts they can touch.
import express, { Router } from 'express';
import { HttpError } from '../../lib/httpError.js';
import { paging } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';

const STATUSES = ['all', 'active', 'inactive', 'deleted'];

function filtersFrom(query) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 60) : '';
  return {
    search,
    year: v.year(query.year),
    section: query.section === 'none' ? 'none' : v.optionalId(query.section, 'Section'),
    status: STATUSES.includes(query.status) ? query.status : 'all',
  };
}

export function accountRoutes({ role, model, service, erased }) {
  const router = Router();

  router.get('/', async (req, res) => {
    const page = paging(req.query);
    const result = await model.list(role, filtersFrom(req.query), page);
    res.json({ ...result, page: page.page, limit: page.limit });
  });

  // For "select all matching".
  router.get('/ids', async (req, res) => {
    res.json({ ids: await model.ids(role, filtersFrom(req.query), 2000) });
  });

  router.post('/', async (req, res) => {
    res.status(201).json(await service.create(role, req.body));
  });

  // A class list is bigger than ordinary requests; parsed only after the role check.
  router.post('/upload', express.json({ limit: '1mb' }), async (req, res) => {
    res.json(await service.upload(role, req.body));
  });

  router.post('/bulk/preview', async (req, res) => {
    res.json(await service.preview(role, req.user, req.body));
  });

  router.post('/bulk', async (req, res) => {
    const result = await service.bulk(role, req.user, req.body);
    if (req.body?.action === 'purge') await erased();
    res.json(result);
  });

  router.get('/:id', async (req, res) => {
    const account = await model.find(role, v.id(req.params.id));
    if (!account) throw new HttpError(404, 'not_found', 'Account not found');
    res.json(account);
  });

  router.patch('/:id', async (req, res) => {
    res.json(await service.update(role, req.user, v.id(req.params.id), req.body));
  });

  return router;
}
