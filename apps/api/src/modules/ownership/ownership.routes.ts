import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  advanceDemoClockRequestSchema,
  HTTP_STATUS,
  resolveKnowledgeConflictRequestSchema,
  UnauthorizedError,
  type DemoClockState,
  type FollowUpSweepResult,
  type InAppNotificationRecord,
  type KnowledgeSearchResult,
  type UserRole,
} from '@resolveai/shared';
import { requireRole } from '../../middleware/auth.js';

export interface OwnershipStore {
  listNotificationsForUserOrRole: (userId: string, role: string) => Promise<InAppNotificationRecord[]>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  getDemoClockState: () => Promise<DemoClockState>;
  advanceDemoClockAndSweep: (hours: number) => Promise<{
    clock: DemoClockState;
    sweep: FollowUpSweepResult;
  }>;
  searchKnowledge: (query: string, limit?: number) => Promise<KnowledgeSearchResult>;
  resolveKnowledgeConflict: (input: {
    winningItemId: string;
    resolutionNote: string;
    actorId: string;
    actorRole: UserRole;
  }) => Promise<void>;
}

const notificationIdParamSchema = z.object({ id: z.string().uuid() });
const knowledgeConflictIdParamSchema = z.object({ id: z.string().uuid() });

export function createOwnershipRouter(
  store: OwnershipStore,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/notifications', async (req, res) => {
    if (!req.user) throw new UnauthorizedError('Authentication required');
    const items = await store.listNotificationsForUserOrRole(req.user.userId, req.user.role);
    res.status(HTTP_STATUS.OK).json({ notifications: items });
  });

  router.post('/notifications/:id/read', async (req, res) => {
    if (!req.user) throw new UnauthorizedError('Authentication required');
    const { id } = notificationIdParamSchema.parse(req.params);
    await store.markNotificationRead(id);
    res.status(HTTP_STATUS.OK).json({ ok: true });
  });

  router.get('/demo/clock', async (_req, res) => {
    const clock = await store.getDemoClockState();
    res.status(HTTP_STATUS.OK).json(clock);
  });

  router.post(
    '/demo/advance-time',
    requireRole('product_manager', 'engineer', 'approver', 'admin'),
    async (req, res) => {
      const { hours } = advanceDemoClockRequestSchema.parse(req.body);
      const result = await store.advanceDemoClockAndSweep(hours);
      res.status(HTTP_STATUS.OK).json(result);
    },
  );

  router.get('/knowledge/search', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const result = await store.searchKnowledge(query, 8);
    res.status(HTTP_STATUS.OK).json(result);
  });

  router.post(
    '/knowledge/conflicts/:id/resolve',
    requireRole('product_manager', 'approver', 'admin'),
    async (req, res) => {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { id } = knowledgeConflictIdParamSchema.parse(req.params);
      const { resolutionNote } = resolveKnowledgeConflictRequestSchema.parse(req.body);
      await store.resolveKnowledgeConflict({
        winningItemId: id,
        resolutionNote,
        actorId: req.user.userId,
        actorRole: req.user.role,
      });
      res.status(HTTP_STATUS.OK).json({ resolved: true });
    },
  );

  return router;
}
