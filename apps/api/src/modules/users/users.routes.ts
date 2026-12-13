import { Router, type RequestHandler } from 'express';
import { HTTP_STATUS, UnauthorizedError } from '@resolveai/shared';
import { requireRole } from '../../middleware/auth.js';
import { adminCreateUserRequestSchema, usersListResponseSchema } from '../auth/auth.schema.js';
import type { AuthService } from '../auth/auth.service.js';

export function createUsersRouter(
  authService: AuthService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use('/users', authenticate, requireRole('admin'));

  router.get('/users', async (_req, res, next) => {
    try {
      const users = await authService.listUsers();
      res.status(HTTP_STATUS.OK).json(usersListResponseSchema.parse({ users }));
    } catch (error) {
      next(error);
    }
  });

  router.post('/users', async (req, res, next) => {
    try {
      if (!req.auth) throw new UnauthorizedError();
      const input = adminCreateUserRequestSchema.parse(req.body);
      const requestId = req.context?.requestId ?? 'unknown';
      const user = await authService.createUserByAdmin(req.auth, input, requestId);
      res.status(HTTP_STATUS.CREATED).json({ user });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
