import type { RequestHandler } from 'express';
import { HTTP_STATUS, UnauthorizedError } from '@resolveai/shared';
import type { CasesOwnershipService } from './cases-ownership.service.js';
import {
  caseIdParamSchema,
  confirmVerificationRequestSchema,
  ticketIdParamSchema,
  unlinkDuplicateRequestSchema,
  updateTicketStatusRequestSchema,
} from './cases.schema.js';

export interface CasesOwnershipController {
  updateTicketStatus: RequestHandler;
  unlinkDuplicate: RequestHandler;
  confirmVerification: RequestHandler;
}

export function createCasesOwnershipController(
  service: CasesOwnershipService,
): CasesOwnershipController {
  return {
    updateTicketStatus: async (req, res) => {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { id, ticketId } = ticketIdParamSchema.parse(req.params);
      const body = updateTicketStatusRequestSchema.parse(req.body);
      const ticket = await service.updateTicketStatus(req.user, id, ticketId, body, req.requestId);
      res.status(HTTP_STATUS.OK).json({ ticket });
    },

    unlinkDuplicate: async (req, res) => {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { id } = caseIdParamSchema.parse(req.params);
      const body = unlinkDuplicateRequestSchema.parse(req.body);
      await service.unlinkDuplicate(req.user, id, body, req.requestId);
      res.status(HTTP_STATUS.OK).json({ unlinked: true });
    },

    confirmVerification: async (req, res) => {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { id } = caseIdParamSchema.parse(req.params);
      const body = confirmVerificationRequestSchema.parse(req.body);
      const updated = await service.confirmVerification(req.user, id, body, req.requestId);
      res.status(HTTP_STATUS.OK).json({ case: updated });
    },
  };
}
