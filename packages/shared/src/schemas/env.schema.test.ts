import { describe, expect, it } from 'vitest';
import {
  HTTP_STATUS,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
  apiEnvSchema,
  parseEnv,
  workerEnvSchema,
} from '../index.js';

describe('env schemas and error types', () => {
  it('parses valid API environment variables with defaults', () => {
    const env = parseEnv(apiEnvSchema, {
      DATABASE_URL: 'postgresql://resolveai:secret@localhost:5432/resolveai',
    });

    expect(env.NODE_ENV).toBe('development');
    expect(env.API_PORT).toBe(4000);
    expect(env.RATE_LIMIT_MAX).toBe(100);
  });

  it('rejects invalid DATABASE_URL', () => {
    expect(() =>
      parseEnv(apiEnvSchema, {
        DATABASE_URL: 'not-a-url',
      }),
    ).toThrowError(/DATABASE_URL/);
  });

  it('transforms WORKER_RUN_STARTUP_PING boolean strings', () => {
    const env = parseEnv(workerEnvSchema, {
      DATABASE_URL: 'postgresql://resolveai:secret@localhost:5432/resolveai',
      WORKER_RUN_STARTUP_PING: 'false',
    });

    expect(env.WORKER_RUN_STARTUP_PING).toBe(false);
    expect(env.WORKER_HEALTH_JOB_INTERVAL_MS).toBe(60_000);
  });

  it('constructs typed AppError subclasses with expected status codes', () => {
    const validation = new ValidationError('Bad input', { field: 'title' });
    const notFound = new NotFoundError();
    const unavailable = new ServiceUnavailableError();

    expect(validation.statusCode).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(validation.code).toBe('VALIDATION_ERROR');
    expect(notFound.statusCode).toBe(HTTP_STATUS.NOT_FOUND);
    expect(unavailable.statusCode).toBe(HTTP_STATUS.SERVICE_UNAVAILABLE);
  });
});
