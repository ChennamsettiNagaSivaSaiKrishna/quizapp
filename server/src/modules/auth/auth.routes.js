import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

export function authRoutes({ controller, requireSession }) {
  const router = Router();
  // Failed tries are limited by the sign-in itself. This limits successful ones: each costs a slow
  // password check, so one account repeating it could hold up everyone else. Refusals (also "busy,
  // try again") do not count.
  const repeated = rateLimit({
    windowMs: 5 * 60_000,
    limit: 60,
    skipFailedRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${req.user?.id ?? String(req.body?.regId ?? '').trim().toUpperCase().slice(0, 24)}`,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'rate_limited', message: 'Too many sign-ins. Wait a few minutes.' },
  });
  router.post('/login', repeated, controller.login);
  router.post('/logout', controller.logout);
  // These two also work while a password change is still required.
  router.get('/me', requireSession, controller.me);
  router.post('/change-password', requireSession, repeated, controller.changePassword);
  return router;
}
