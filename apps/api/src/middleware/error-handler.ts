import type { NextFunction, Request, Response } from 'express';
import {
  AppError,
  HTTP_STATUS,
  type ApiErrorBody,
  type StructuredLogger,
} from '@resolveai/shared';
import { ZodError } from 'zod';

/**
 * Centralized Express error handler mapping ZodError, AppError, and unexpected errors
 * to a consistent typed JSON envelope.
 */
export function createErrorHandlerMiddleware(fallbackLogger: StructuredLogger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = req.context?.requestId ?? 'unknown';
    const logger = req.context?.logger ?? fallbackLogger;

    if (err instanceof ZodError) {
      const body: ApiErrorBody = {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          requestId,
          details: err.flatten(),
        },
      };
      res.status(HTTP_STATUS.BAD_REQUEST).json(body);
      return;
    }

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error({ err, code: err.code }, err.message);
      } else {
        logger.warn({ code: err.code }, err.message);
      }

      const body: ApiErrorBody = {
        error: {
          code: err.code,
          message: err.message,
          requestId,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      };
      res.status(err.statusCode).json(body);
      return;
    }

    logger.error({ err }, 'Unhandled error in Express pipeline');
    const body: ApiErrorBody = {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred',
        requestId,
      },
    };
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json(body);
  };
}
