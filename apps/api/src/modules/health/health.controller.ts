import type { NextFunction, Request, Response } from 'express';
import type { HealthService } from './health.service.js';

export interface HealthController {
  getHealth: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

/**
 * Maps HTTP requests for `/api/v1/health` to the health service.
 */
export function createHealthController(healthService: HealthService): HealthController {
  return {
    getHealth: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const requestId = req.context?.requestId ?? 'unknown';
        const result = await healthService.getHealth(requestId);
        res.status(result.httpStatus).json(result.body);
      } catch (error) {
        next(error);
      }
    },
  };
}
