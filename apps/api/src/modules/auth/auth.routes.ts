import { Router, type RequestHandler } from 'express';
import type { AuthController } from './auth.controller.js';

export function createAuthRouter(
  controller: AuthController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.post('/auth/login', controller.login);
  router.post('/auth/register', controller.register);
  router.post('/auth/logout', controller.logout);
  router.get('/auth/me', authenticate, controller.me);
  return router;
}
