import type { NextFunction, Request, Response } from 'express';

/**
 * Logs structured request completion metrics (method, path, status, duration, request_id, case_id).
 */
export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startedAt = performance.now();

  res.on('finish', () => {
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    const logger = req.context?.logger;
    if (!logger) {
      return;
    }

    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level](
      {
        method: req.method,
        path: req.originalUrl,
        status_code: res.statusCode,
        duration_ms: durationMs,
      },
      'http_request_completed',
    );
  });

  next();
}
