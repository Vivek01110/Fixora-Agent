import { Router, type RequestHandler } from 'express';
import { requirePermission } from '../../middleware/auth.js';
import type { CasesController } from './cases.controller.js';

export function createCasesRouter(
  controller: CasesController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use('/cases', authenticate);
  router.get('/cases', requirePermission('cases:read_own'), controller.list);
  router.post('/cases', requirePermission('cases:create'), controller.create);
  router.get('/cases/:id', requirePermission('cases:read_own'), controller.getById);
  router.post('/cases/:id/transitions', requirePermission('cases:transition'), controller.transition);
  return router;
}
