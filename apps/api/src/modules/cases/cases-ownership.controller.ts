import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS, UnauthorizedError } from '@resolveai/shared';
import type { CasesOwnershipService } from './cases-ownership.service.js';
import {
  applyProposalEditRequestSchema,
  caseIdParamSchema,
  confirmVerificationRequestSchema,
  ticketIdParamSchema,
  triggerAgentActionRequestSchema,
  unlinkDuplicateRequestSchema,
  updateTicketStatusRequestSchema,
} from './cases.schema.js';

export interface CasesOwnershipController {
  updateTicketStatus: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  unlinkDuplicate: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  confirmVerification: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  runAgentTrigger: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  applyProposalEdit: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createCasesOwnershipController(
  service: CasesOwnershipService,
): CasesOwnershipController {
  return {
    updateTicketStatus: async (req, res, next) => {
      try {
        if (!req.auth) throw new UnauthorizedError('Authentication required');
        const { id, ticketId } = ticketIdParamSchema.parse(req.params);
        const body = updateTicketStatusRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const ticket = await service.updateTicketStatus(req.auth, id, ticketId, body, requestId);
        res.status(HTTP_STATUS.OK).json({ ticket });
      } catch (error) {
        next(error);
      }
    },

    unlinkDuplicate: async (req, res, next) => {
      try {
        if (!req.auth) throw new UnauthorizedError('Authentication required');
        const { id } = caseIdParamSchema.parse(req.params);
        const body = unlinkDuplicateRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        await service.unlinkDuplicate(req.auth, id, body, requestId);
        res.status(HTTP_STATUS.OK).json({ unlinked: true });
      } catch (error) {
        next(error);
      }
    },

    confirmVerification: async (req, res, next) => {
      try {
        if (!req.auth) throw new UnauthorizedError('Authentication required');
        const { id } = caseIdParamSchema.parse(req.params);
        const body = confirmVerificationRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const updated = await service.confirmVerification(req.auth, id, body, requestId);
        res.status(HTTP_STATUS.OK).json({ case: updated });
      } catch (error) {
        next(error);
      }
    },

    runAgentTrigger: async (req, res, next) => {
      try {
        if (!req.auth) throw new UnauthorizedError('Authentication required');
        const { id } = caseIdParamSchema.parse(req.params);
        const body = triggerAgentActionRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        await service.runAgentTrigger(req.auth, id, body.trigger, requestId);
        res.status(HTTP_STATUS.OK).json({ queued: true, trigger: body.trigger });
      } catch (error) {
        next(error);
      }
    },

    applyProposalEdit: async (req, res, next) => {
      try {
        if (!req.auth) throw new UnauthorizedError('Authentication required');
        const { id } = caseIdParamSchema.parse(req.params);
        const body = applyProposalEditRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const proposal = await service.applyProposalEdit(req.auth, id, body, requestId);
        res.status(HTTP_STATUS.OK).json({ proposal });
      } catch (error) {
        next(error);
      }
    },
  };
}
