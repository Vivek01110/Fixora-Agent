import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ValidationError, createLogger, type ApiEnv } from '@resolveai/shared';
import { createApp } from './app.js';

const baseEnv: ApiEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://resolveai:secret@localhost:5432/resolveai',
  API_PORT: 4000,
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX: 100,
  JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
  JWT_EXPIRES_IN: '1h',
  AUTH_COOKIE_NAME: 'resolveai_token',
};

describe('API application foundation', () => {
  it('returns 200 on GET /api/v1/health when database is healthy and sets security/request-id headers', async () => {
    const app = createApp({
      env: baseEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({
        status: 'up',
        pgvector: true,
        latencyMs: 1.5,
      }),
    });

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.body.status).toBe('ok');
    expect(response.body.database).toEqual({
      status: 'up',
      pgvector: true,
      latencyMs: 1.5,
    });
  });

  it('preserves caller-supplied x-request-id header', async () => {
    const app = createApp({
      env: baseEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({ status: 'up', pgvector: true }),
    });

    const response = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', 'req-custom-123');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBe('req-custom-123');
    expect(response.body.requestId).toBe('req-custom-123');
  });

  it('returns 503 on GET /api/v1/health when database is down', async () => {
    const app = createApp({
      env: baseEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({
        status: 'down',
        pgvector: false,
        error: 'ECONNREFUSED',
      }),
    });

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(503);
    expect(response.body.status).toBe('degraded');
    expect(response.body.database.status).toBe('down');
  });

  it('returns structured 404 error envelope for unknown routes', async () => {
    const app = createApp({
      env: baseEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({ status: 'up', pgvector: true }),
    });

    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('maps ZodError, AppError, and unexpected errors in the error handler', async () => {
    const testRoutes = Router();
    testRoutes.get('/test/zod', () => {
      z.object({ title: z.string() }).parse({});
    });
    testRoutes.get('/test/app-error', () => {
      throw new ValidationError('Invalid case payload');
    });
    testRoutes.get('/test/unhandled', () => {
      throw new Error('sensitive internal trace');
    });

    const app = createApp({
      env: baseEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({ status: 'up', pgvector: true }),
      extraApiRoutes: testRoutes,
    });

    const zodRes = await request(app).get('/api/v1/test/zod');
    expect(zodRes.status).toBe(400);
    expect(zodRes.body.error.code).toBe('VALIDATION_ERROR');

    const appRes = await request(app).get('/api/v1/test/app-error');
    expect(appRes.status).toBe(400);
    expect(appRes.body.error.message).toBe('Invalid case payload');

    const unknownRes = await request(app).get('/api/v1/test/unhandled');
    expect(unknownRes.status).toBe(500);
    expect(unknownRes.body.error.code).toBe('INTERNAL_ERROR');
    expect(unknownRes.body.error.message).not.toContain('sensitive');
  });

  it('enforces rate limiting on /api/v1 routes', async () => {
    const app = createApp({
      env: { ...baseEnv, RATE_LIMIT_MAX: 2 },
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({ status: 'up', pgvector: true }),
    });

    const first = await request(app).get('/api/v1/health');
    const second = await request(app).get('/api/v1/health');
    const third = await request(app).get('/api/v1/health');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
  });
});
