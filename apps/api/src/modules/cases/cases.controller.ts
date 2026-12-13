import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS, UnauthorizedError } from '@resolveai/shared';
import {
  caseIdParamSchema,
  createCaseRequestSchema,
  transitionCaseRequestSchema,
} from './cases.schema.js';
import type { CasesService } from './cases.service.js';

export interface CasesController {
  create: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  list: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getById: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  transition: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createCasesController(casesService: CasesService): CasesController {
  return {
    create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) {
          throw new UnauthorizedError();
        }
        const input = createCaseRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const created = await casesService.createCase(req.auth, input, requestId);
        res.status(HTTP_STATUS.CREATED).json({ case: created });
      } catch (error) {
        next(error);
      }
    },

    list: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) {
          throw new UnauthorizedError();
        }
        const payload = await casesService.listCases(req.auth);
        res.status(HTTP_STATUS.OK).json(payload);
      } catch (error) {
        next(error);
      }
    },

    getById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) {
          throw new UnauthorizedError();
        }
        const { id } = caseIdParamSchema.parse(req.params);
        const payload = await casesService.getCaseDetail(req.auth, id);
        res.status(HTTP_STATUS.OK).json(payload);
      } catch (error) {
        next(error);
      }
    },

    transition: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) {
          throw new UnauthorizedError();
        }
        const { id } = caseIdParamSchema.parse(req.params);
        const input = transitionCaseRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const updated = await casesService.transitionCase(req.auth, id, input, requestId);
        res.status(HTTP_STATUS.OK).json({ case: updated });
      } catch (error) {
        next(error);
      }
    },
  };
}
