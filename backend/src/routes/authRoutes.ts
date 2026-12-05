import { Router } from 'express';
import * as authController from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { createLoginRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  loginSchema,
  registerSchema,
  profileSchema,
  passwordSchema,
} from '../validators/authSchemas.js';

export function createAuthRouter(): Router {
  const router = Router();
  const loginRateLimiter = createLoginRateLimiter();

  router.post('/register', validate({ body: registerSchema }), authController.register);
  router.post('/login', loginRateLimiter, validate({ body: loginSchema }), authController.login);
  router.post('/logout', requireAuth, requireCsrf, authController.logout);
  router.get('/me', requireAuth, authController.me);

  router.patch(
    '/profile',
    requireAuth,
    requireCsrf,
    validate({ body: profileSchema }),
    authController.profile,
  );
  router.post(
    '/password',
    requireAuth,
    requireCsrf,
    createLoginRateLimiter(),
    validate({ body: passwordSchema }),
    authController.password,
  );
  router.get('/summary', requireAuth, authController.summary);
  return router;
}
