import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS, UnauthorizedError } from '@resolveai/shared';
import {
  addCaseEvidenceSchema,
  caseIdParamSchema,
  createCaseRequestSchema,
  overrideClassificationSchema,
  postCaseMessageSchema,
  transitionCaseRequestSchema,
} from './cases.schema.js';
import type { CasesService } from './cases.service.js';

export type SubscribeCaseUpdatesFn = (
  caseId: string,
  onUpdate: () => void,
) => Promise<() => Promise<void>>;

export interface CasesController {
  create: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  list: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  getById: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  transition: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  postMessage: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  addEvidence: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  overrideClassification: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  streamEvents: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

export function createCasesController(
  casesService: CasesService,
  subscribeCaseUpdates?: SubscribeCaseUpdatesFn,
): CasesController {
  return {
    create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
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
        if (!req.auth) throw new UnauthorizedError();
        const payload = await casesService.listCases(req.auth);
        res.status(HTTP_STATUS.OK).json(payload);
      } catch (error) {
        next(error);
      }
    },

    getById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id } = caseIdParamSchema.parse(req.params);
        const payload = await casesService.getCaseDetail(req.auth, id);
        res.status(HTTP_STATUS.OK).json(payload);
      } catch (error) {
        next(error);
      }
    },

    transition: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id } = caseIdParamSchema.parse(req.params);
        const input = transitionCaseRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const updated = await casesService.transitionCase(req.auth, id, input, requestId);
        res.status(HTTP_STATUS.OK).json({ case: updated });
      } catch (error) {
        next(error);
      }
    },

    postMessage: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id } = caseIdParamSchema.parse(req.params);
        const input = postCaseMessageSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const created = await casesService.postMessage(req.auth, id, input, requestId);
        res.status(HTTP_STATUS.CREATED).json({ message: created });
      } catch (error) {
        next(error);
      }
    },

    addEvidence: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id } = caseIdParamSchema.parse(req.params);
        const input = addCaseEvidenceSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const created = await casesService.addEvidence(req.auth, id, input, requestId);
        res.status(HTTP_STATUS.CREATED).json({ evidence: created });
      } catch (error) {
        next(error);
      }
    },

    overrideClassification: async (
      req: Request,
      res: Response,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id } = caseIdParamSchema.parse(req.params);
        const input = overrideClassificationSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const created = await casesService.overrideClassification(req.auth, id, input, requestId);
        res.status(HTTP_STATUS.CREATED).json({ classification: created });
      } catch (error) {
        next(error);
      }
    },

    streamEvents: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) throw new UnauthorizedError();
        const { id } = caseIdParamSchema.parse(req.params);
        await casesService.assertCaseAccess(req.auth, id);

        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders();
        res.write(`event: connected\ndata: ${JSON.stringify({ caseId: id })}\n\n`);

        const heartbeat = setInterval(() => {
          res.write(': keepalive\n\n');
        }, 25_000);

        let closed = false;
        let unsubscribe: (() => Promise<void>) | undefined;
        req.on('close', () => {
          closed = true;
          clearInterval(heartbeat);
          if (unsubscribe) {
            void unsubscribe();
          }
          res.end();
        });

        if (subscribeCaseUpdates) {
          const unsub = await subscribeCaseUpdates(id, () => {
            if (!closed) {
              res.write(
                `event: case_updated\ndata: ${JSON.stringify({ caseId: id, at: new Date().toISOString() })}\n\n`,
              );
            }
          });
          if (closed) {
            void unsub();
          } else {
            unsubscribe = unsub;
          }
        }
      } catch (error) {
        next(error);
      }
    },
  };
}
