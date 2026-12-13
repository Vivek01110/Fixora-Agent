import { HTTP_STATUS, type DatabaseHealth, type HealthResponse } from '@resolveai/shared';
import { healthResponseSchema } from './health.schema.js';

export type CheckDatabaseHealthFn = () => Promise<DatabaseHealth>;

export interface HealthCheckResult {
  httpStatus: number;
  body: HealthResponse;
}

/**
 * Evaluates API and database readiness and validates the output contract with Zod.
 */
export class HealthService {
  constructor(private readonly checkDatabaseHealth: CheckDatabaseHealthFn) {}

  async getHealth(requestId: string): Promise<HealthCheckResult> {
    const database = await this.checkDatabaseHealth();
    const isHealthy = database.status === 'up';

    const body = healthResponseSchema.parse({
      status: isHealthy ? 'ok' : 'degraded',
      service: 'api',
      database,
      requestId,
      timestamp: new Date().toISOString(),
    });

    return {
      httpStatus: isHealthy ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE,
      body,
    };
  }
}
