import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { REQUEST_ID_HEADER, type StructuredLogger } from '@resolveai/shared';

export interface RequestContextLocals {
  requestId: string;
  caseId: string | null;
  logger: StructuredLogger;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      context?: RequestContextLocals;
    }
  }
}

function readHeaderString(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 && trimmed.length <= 128 ? trimmed : undefined;
  }
  return undefined;
}

/**
 * Ensures every incoming request has a correlation request ID and child structured logger.
 */
export function createRequestIdMiddleware(baseLogger: StructuredLogger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId = readHeaderString(req.headers[REQUEST_ID_HEADER]) ?? randomUUID();
    const caseId = readHeaderString(req.headers['x-case-id']) ?? null;

    const logger = baseLogger.child({
      request_id: requestId,
      case_id: caseId,
    });

    req.context = {
      requestId,
      caseId,
      logger,
    };

    res.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  };
}
