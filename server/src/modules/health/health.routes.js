import { Router } from 'express';

export function healthRoutes(db) {
  const router = Router();
  router.get('/', async (req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  return router;
}
