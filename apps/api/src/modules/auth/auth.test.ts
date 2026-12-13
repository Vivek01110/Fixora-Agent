import argon2 from 'argon2';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLogger, type ApiEnv } from '@resolveai/shared';
import { createApp } from '../../app.js';
import type { AuthAuditWriter, AuthUserRecord, AuthUsersStore } from './auth.service.js';

const testEnv: ApiEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://resolveai:secret@localhost:5432/resolveai',
  API_PORT: 4000,
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX: 200,
  JWT_SECRET: 'phase1-auth-test-jwt-secret-key',
  JWT_EXPIRES_IN: '1h',
  AUTH_COOKIE_NAME: 'resolveai_token',
};

describe('Auth endpoints (login / logout / me)', () => {
  let users: AuthUserRecord[] = [];
  const auditEvents: string[] = [];

  beforeAll(async () => {
    const passwordHash = await argon2.hash('ResolveAI!123', { type: argon2.argon2id });
    users = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'requester@resolveai.local',
        name: 'Riley Requester',
        passwordHash,
        role: 'requester',
        isActive: true,
        createdAt: new Date(),
      },
      {
        id: '99999999-9999-4999-8999-999999999999',
        email: 'admin@resolveai.local',
        name: 'Alex Admin',
        passwordHash,
        role: 'admin',
        isActive: true,
        createdAt: new Date(),
      },
    ];
  });

  function buildAuthApp() {
    const usersStore: AuthUsersStore = {
      findByEmail: async (email) => users.find((u) => u.email === email) ?? null,
      findById: async (id) => users.find((u) => u.id === id) ?? null,
      createUser: async (input) => {
        const record: AuthUserRecord = {
          id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(users.length + 1).padStart(12, '0')}`,
          email: input.email,
          name: input.name,
          passwordHash: input.passwordHash,
          role: input.role,
          isActive: true,
          createdAt: new Date(),
        };
        users.push(record);
        return record;
      },
      listAll: async () =>
        users.map((u) => ({
          id: u.id,
          email: u.email,
          name: u.name,
          role: u.role,
          isActive: u.isActive,
          createdAt: u.createdAt.toISOString(),
        })),
    };
    const auditWriter: AuthAuditWriter = {
      append: async (entry) => {
        auditEvents.push(entry.eventType);
        return entry;
      },
    };

    return createApp({
      env: testEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({ status: 'up', pgvector: true }),
      usersStore,
      auditWriter,
    });
  }

  it('rejects invalid credentials and supports cookie login, /me, and logout', async () => {
    const app = buildAuthApp();

    const invalidRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'requester@resolveai.local', password: 'wrongpassword' });
    expect(invalidRes.status).toBe(401);

    const unauthMe = await request(app).get('/api/v1/auth/me');
    expect(unauthMe.status).toBe(401);

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'requester@resolveai.local', password: 'ResolveAI!123' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('requester');
    const cookies = loginRes.headers['set-cookie'];
    expect(cookies?.[0]).toContain('HttpOnly');
    expect(auditEvents).toContain('auth.login');

    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('requester@resolveai.local');

    const logoutRes = await agent.post('/api/v1/auth/logout');
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/v1/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('allows public requester signup while enforcing admin RBAC for team accounts', async () => {
    const app = buildAuthApp();

    const signupAgent = request.agent(app);
    const registerRes = await signupAgent.post('/api/v1/auth/register').send({
      name: 'New Candidate',
      email: 'candidate@resolveai.local',
      password: 'Password!123',
      role: 'admin', // Ignored by server: public signup is always requester
    });
    expect(registerRes.status).toBe(201);
    expect(registerRes.body.user.role).toBe('requester');
    expect(registerRes.headers['set-cookie']?.[0]).toContain('HttpOnly');

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Duplicate',
      email: 'candidate@resolveai.local',
      password: 'Password!123',
    });
    expect(dupRes.status).toBe(409);

    const forbiddenAdmin = await signupAgent.post('/api/v1/users').send({
      name: 'Attempt Eng',
      email: 'eng-attempt@resolveai.local',
      password: 'Password!123',
      role: 'engineer',
    });
    expect(forbiddenAdmin.status).toBe(403);

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/login')
      .send({ email: 'admin@resolveai.local', password: 'ResolveAI!123' });

    const createEng = await adminAgent.post('/api/v1/users').send({
      name: 'Sam Engineer',
      email: 'sam.eng@resolveai.local',
      password: 'Password!123',
      role: 'engineer',
    });
    expect(createEng.status).toBe(201);
    expect(createEng.body.user.role).toBe('engineer');

    const listUsersRes = await adminAgent.get('/api/v1/users');
    expect(listUsersRes.status).toBe(200);
    expect(listUsersRes.body.users.length).toBeGreaterThanOrEqual(4);
  });
});
