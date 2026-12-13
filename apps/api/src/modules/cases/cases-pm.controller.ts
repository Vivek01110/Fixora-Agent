import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS, UnauthorizedError } from '@resolveai/shared';
import type { CasesPmService } from './cases-pm.service.js';
import {
  approvalDecisionRequestSchema,
  approvalIdParamSchema,
  conflictIdParamSchema,
  resolveConflictRequestSchema,
} from './cases.schema.js';

export interface CasesPmController {
  resolveConflict: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  decideApproval: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createCasesPmController(pmService: CasesPmService): CasesPmController {
  return {
    resolveConflict: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id, conflictId } = conflictIdParamSchema.parse(req.params);
        const input = resolveConflictRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        await pmService.resolveConflict(req.auth, id, conflictId, input, requestId);
        res.status(HTTP_STATUS.OK).json({ ok: true });
      } catch (error) {
        next(error);
      }
    },

    decideApproval: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id, approvalId } = approvalIdParamSchema.parse(req.params);
        const input = approvalDecisionRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const approval = await pmService.decideApproval(req.auth, id, approvalId, input, requestId);
        res.status(HTTP_STATUS.OK).json({ approval });
      } catch (error) {
        next(error);
      }
    },
  };
}
