// Faculty only (guarded where this router is mounted).
// `/proctoring` is the one switch the present Settings screen uses; `/` is everything.
import { Router } from 'express';
import * as v from '../../lib/validate.js';

export function settingsRoutes(settings) {
  const router = Router();
  const camera = async () => {
    const all = await settings.read();
    return { camera: all.camera, photoDays: all.photoDays };
  };

  router.get('/', async (req, res) => res.json(await settings.read()));
  router.put('/', async (req, res) => res.json(await settings.save(req.body, req.user.id)));
  router.get('/proctoring', async (req, res) => res.json(await camera()));
  router.put('/proctoring', async (req, res) => {
    await settings.save({ camera: v.bool(req.body?.camera, 'Camera proctoring') }, req.user.id);
    res.json(await camera());
  });
  return router;
}
