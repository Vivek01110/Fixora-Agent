import argon2 from 'argon2';
import { Router } from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  assertValidCaseTransition,
  createLogger,
  HTTP_STATUS,
  NotFoundError,
  type ApiEnv,
  type CaseSummary,
  type TimelineItem,
  type UserRole,
} from '@resolveai/shared';
import { createApp } from '../../app.js';
import { createAuthenticateMiddleware, requireRole } from '../../middleware/auth.js';
import type { AuthAuditWriter, AuthUserRecord, AuthUsersStore } from '../auth/auth.service.js';
import type { CasesStore } from './cases.service.js';

const testEnv: ApiEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://resolveai:secret@localhost:5432/resolveai',
  API_PORT: 4000,
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX: 200,
  JWT_SECRET: 'phase1-cases-test-jwt-secret-key',
  JWT_EXPIRES_IN: '1h',
  AUTH_COOKIE_NAME: 'resolveai_token',
};

describe('Cases RBAC, ownership scoping, transitions, and audit trail', () => {
  let users: AuthUserRecord[] = [];

  beforeAll(async () => {
    const passwordHash = await argon2.hash('ResolveAI!123', { type: argon2.argon2id });
    const makeUser = (id: string, email: string, name: string, role: UserRole): AuthUserRecord => ({
      id,
      email,
      name,
      passwordHash,
      role,
      isActive: true,
      createdAt: new Date(),
    });
    users = [
      makeUser('11111111-1111-4111-8111-111111111111', 'req1@resolveai.local', 'Req 1', 'requester'),
      makeUser('22222222-2222-4222-8222-222222222222', 'req2@resolveai.local', 'Req 2', 'requester'),
      makeUser('33333333-3333-4333-8333-333333333333', 'eng@resolveai.local', 'Eli Eng', 'engineer'),
      makeUser('44444444-4444-4444-8444-444444444444', 'app@resolveai.local', 'Ava App', 'approver'),
    ];
  });

  function buildCasesApp() {
    const cases = new Map<string, CaseSummary>();
    const timelines = new Map<string, TimelineItem[]>();
    const auditLogs: Array<{ eventType: string; fromState?: string | null; toState?: string | null }> =
      [];
    let seq = 1;

    const usersStore: AuthUsersStore = {
      findByEmail: async (email) => users.find((u) => u.email === email) ?? null,
      findById: async (id) => users.find((u) => u.id === id) ?? null,
    };
    const auditWriter: AuthAuditWriter = {
      append: async (entry) => {
        auditLogs.push({ eventType: entry.eventType });
        return entry;
      },
    };
    const casesStore: CasesStore = {
      createWithAudit: async (input) => {
        const id = `aaaaaaaa-aaaa-4aaa-8aaa-${String(seq++).padStart(12, '0')}`;
        const now = new Date().toISOString();
        const requester = users.find((u) => u.id === input.requesterId);
        const record: CaseSummary = {
          id,
          caseNumber: `RES-000${seq}`,
          title: input.title,
          description: input.description,
          state: 'intake',
          priority: input.priority,
          requesterId: input.requesterId,
          requesterName: requester?.name ?? 'Unknown',
          assigneeId: null,
          createdAt: now,
          updatedAt: now,
        };
        cases.set(id, record);
        timelines.set(id, [
          {
            id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(seq).padStart(12, '0')}`,
            kind: 'audit_event',
            title: 'case.created',
            summary: 'Initialized in intake',
            actorRole: input.requesterRole,
            actorName: null,
            fromState: null,
            toState: 'intake',
            createdAt: now,
          },
        ]);
        auditLogs.push({ eventType: 'case.created', fromState: null, toState: 'intake' });
        return record;
      },
      listVisible: async (filter) => {
        const all = [...cases.values()];
        return filter.requesterId ? all.filter((c) => c.requesterId === filter.requesterId) : all;
      },
      findById: async (caseId) => cases.get(caseId) ?? null,
      transitionWithAudit: async (input) => {
        const current = cases.get(input.caseId);
        if (!current) throw new NotFoundError('Case not found');
        assertValidCaseTransition(current.state, input.toState);
        const now = new Date().toISOString();
        const updated: CaseSummary = { ...current, state: input.toState, updatedAt: now };
        cases.set(input.caseId, updated);
        const list = timelines.get(input.caseId) ?? [];
        list.push({
          id: `cccccccc-cccc-4ccc-8ccc-${String(seq++).padStart(12, '0')}`,
          kind: 'audit_event',
          title: 'case.state_changed',
          summary: `Transitioned ${current.state} -> ${input.toState}`,
          actorRole: input.actorRole,
          actorName: null,
          fromState: current.state,
          toState: input.toState,
          createdAt: now,
        });
        timelines.set(input.caseId, list);
        auditLogs.push({
          eventType: 'case.state_changed',
          fromState: current.state,
          toState: input.toState,
        });
        return updated;
      },
      getTimeline: async (caseId) => timelines.get(caseId) ?? [],
    };

    const extraApiRoutes = Router();
    extraApiRoutes.post(
      '/approvals-check',
      createAuthenticateMiddleware(testEnv),
      requireRole('approver', 'admin'),
      (_req, res) => {
        res.status(HTTP_STATUS.OK).json({ approved: true });
      },
    );

    const app = createApp({
      env: testEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({ status: 'up', pgvector: true }),
      usersStore,
      auditWriter,
      casesStore,
      extraApiRoutes,
    });
    return { app, auditLogs };
  }

  async function signInAs(app: ReturnType<typeof createApp>, email: string) {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ email, password: 'ResolveAI!123' });
    return agent;
  }

  it('enforces requester ownership, role middleware, transition rules, and audit logging', async () => {
    const { app, auditLogs } = buildCasesApp();
    const req1 = await signInAs(app, 'req1@resolveai.local');
    const req2 = await signInAs(app, 'req2@resolveai.local');
    const eng = await signInAs(app, 'eng@resolveai.local');
    const approver = await signInAs(app, 'app@resolveai.local');

    const createdRes = await req1.post('/api/v1/cases').send({
      title: 'Dashboard numbers mismatch',
      description: 'Totals on the collection dashboard differ from the export CSV.',
      priority: 'high',
    });
    expect(createdRes.status).toBe(201);
    const caseId = createdRes.body.case.id as string;

    // Requester 2 cannot list or view Requester 1's case
    const req2List = await req2.get('/api/v1/cases');
    expect(req2List.body.cases).toHaveLength(0);
    expect((await req2.get(`/api/v1/cases/${caseId}`)).status).toBe(403);

    // Requester cannot transition state; engineer cannot pass requireRole('approver', 'admin')
    expect(
      (await req1.post(`/api/v1/cases/${caseId}/transitions`).send({ toState: 'triage' })).status,
    ).toBe(403);
    expect((await eng.post('/api/v1/approvals-check')).status).toBe(403);
    expect((await approver.post('/api/v1/approvals-check')).status).toBe(200);

    // Illegal move intake -> closed is rejected with 409 without mutating state
    const illegalMove = await eng
      .post(`/api/v1/cases/${caseId}/transitions`)
      .send({ toState: 'closed' });
    expect(illegalMove.status).toBe(409);
    expect(illegalMove.body.error.code).toBe('INVALID_STATE_TRANSITION');
    expect((await eng.get(`/api/v1/cases/${caseId}`)).body.case.state).toBe('intake');

    // Legal move intake -> triage succeeds and appends audit event
    const legalMove = await eng
      .post(`/api/v1/cases/${caseId}/transitions`)
      .send({ toState: 'triage', reason: 'Begin initial triage' });
    expect(legalMove.status).toBe(200);
    expect(legalMove.body.case.state).toBe('triage');

    const detailAfter = await eng.get(`/api/v1/cases/${caseId}`);
    expect(
      detailAfter.body.timeline.some(
        (item: TimelineItem) =>
          item.kind === 'audit_event' && item.fromState === 'intake' && item.toState === 'triage',
      ),
    ).toBe(true);
    expect(
      auditLogs.some(
        (a) => a.eventType === 'case.state_changed' && a.fromState === 'intake' && a.toState === 'triage',
      ),
    ).toBe(true);
  });
});
