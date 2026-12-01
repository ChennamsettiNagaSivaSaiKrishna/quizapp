// /backup is faculty only (see app.js). /backup/check takes the raw zip, so it skips the JSON body parser.
import { Router } from 'express';

export function backupRoutes({ backup, sessions }) {
  const router = Router();
  router.get('/', async (req, res) => res.json(await backup.summary()));
  router.get('/download', async (req, res) => {
    try {
      await backup.download(req.user, req.query, res);
    } catch (error) {
      if (res.headersSent) res.destroy(error);
      else throw error;
    }
  });
  router.post('/check', async (req, res) => res.json(await backup.check(req.user, req)));
  router.delete('/check', async (req, res) => {
    await backup.cancel(req.user);
    res.status(204).end();
  });
  // Adds missing files only: no data changes, so nobody is signed out.
  router.post('/files', async (req, res) => res.json(await backup.putBack(req.user, req.body)));
  router.post('/restore', async (req, res) => {
    const result = await backup.restore(req.user, req.body);
    // Everyone was signed out, this browser too.
    sessions.clear(res);
    res.json(result);
  });
  return router;
}
