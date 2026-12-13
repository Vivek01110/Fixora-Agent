import { Router, type RequestHandler } from 'express';
import { requirePermission, requireRole } from '../../middleware/auth.js';
import type { CasesOwnershipController } from './cases-ownership.controller.js';
import type { CasesPmController } from './cases-pm.controller.js';
import type { CasesController } from './cases.controller.js';

export function createCasesRouter(
  controller: CasesController,
  authenticate: RequestHandler,
  pmController?: CasesPmController,
  ownershipController?: CasesOwnershipController,
): Router {
  const router = Router();
  router.use('/cases', authenticate);
  router.get('/cases', requirePermission('cases:read_own'), controller.list);
  router.post('/cases', requirePermission('cases:create'), controller.create);
  router.get('/cases/:id', requirePermission('cases:read_own'), controller.getById);
  router.get('/cases/:id/events', requirePermission('cases:read_own'), controller.streamEvents);
  router.post('/cases/:id/messages', requirePermission('cases:read_own'), controller.postMessage);
  router.post('/cases/:id/evidence', requirePermission('cases:transition'), controller.addEvidence);
  router.post(
    '/cases/:id/classification/override',
    requirePermission('cases:transition'),
    controller.overrideClassification,
  );
  router.post('/cases/:id/transitions', requirePermission('cases:transition'), controller.transition);

  if (pmController) {
    router.post(
      '/cases/:id/conflicts/:conflictId/resolve',
      requireRole('product_manager', 'approver', 'admin'),
      pmController.resolveConflict,
    );
    router.post(
      '/cases/:id/approvals/:approvalId/decide',
      requirePermission('approvals:decide'),
      pmController.decideApproval,
    );
  }

  if (ownershipController) {
    router.patch(
      '/cases/:id/tickets/:ticketId',
      requirePermission('cases:transition'),
      ownershipController.updateTicketStatus,
    );
    router.post(
      '/cases/:id/duplicate/unlink',
      requirePermission('cases:transition'),
      ownershipController.unlinkDuplicate,
    );
    router.post(
      '/cases/:id/verify/confirm',
      requirePermission('cases:read_own'),
      ownershipController.confirmVerification,
    );
    router.post(
      '/cases/:id/agent/run',
      requirePermission('cases:transition'),
      ownershipController.runAgentTrigger,
    );
    router.post(
      '/cases/:id/proposals/apply',
      requirePermission('cases:transition'),
      ownershipController.applyProposalEdit,
    );
  }

  return router;
}
