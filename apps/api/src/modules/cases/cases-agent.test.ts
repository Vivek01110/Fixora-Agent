import argon2 from 'argon2';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createLogger,
  type ApiEnv,
  type CaseSummary,
  type ClassificationRecord,
  type RunCaseAgentPayload,
  type UserRole,
} from '@resolveai/shared';
import { createApp } from '../../app.js';
import type { AuthAuditWriter, AuthUserRecord, AuthUsersStore } from '../auth/auth.service.js';
import type { CaseAgentArtifactsStore, CasesStore } from './cases.service.js';

const testEnv: ApiEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://resolveai:secret@localhost:5432/resolveai',
  API_PORT: 4000,
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX: 200,
  JWT_SECRET: 'phase3-cases-agent-test-secret-key',
  JWT_EXPIRES_IN: '1h',
  AUTH_COOKIE_NAME: 'resolveai_token',
};

describe('Phase 3 Case messages, evidence, override, and SSE routes', () => {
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
      makeUser('11111111-1111-4111-8111-111111111111', 'req@resolveai.local', 'Req', 'requester'),
      makeUser('33333333-3333-4333-8333-333333333333', 'eng@resolveai.local', 'Eng', 'engineer'),
    ];
  });

  it('enqueues worker jobs on message/evidence and records human override feedback', async () => {
    const enqueued: RunCaseAgentPayload[] = [];
    const classifications: ClassificationRecord[] = [];
    const messages: Array<{ id: string; senderRole: string; content: string; createdAt: string }> = [];
    const overrideFeedbacks: Array<{ reason: string; category: string }> = [];
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    const caseRecord: CaseSummary = {
      id: caseId,
      caseNumber: 'RES-3001',
      title: 'Dialer blocks calls',
      description: 'Blocked at 7 PM',
      state: 'triage',
      priority: 'high',
      requesterId: '11111111-1111-4111-8111-111111111111',
      requesterName: 'Req',
      assigneeId: null,
      createdAt: '2026-12-13T08:00:00.000Z',
      updatedAt: '2026-12-13T08:00:00.000Z',
    };

    const usersStore: AuthUsersStore = {
      findByEmail: async (email) => users.find((u) => u.email === email) ?? null,
      findById: async (id) => users.find((u) => u.id === id) ?? null,
    };
    const auditWriter: AuthAuditWriter = { append: async (e) => e };
    const casesStore: CasesStore = {
      createWithAudit: async () => caseRecord,
      listVisible: async () => [caseRecord],
      findById: async (id) => (id === caseId ? caseRecord : null),
      transitionWithAudit: async () => caseRecord,
      getTimeline: async () => [],
    };
    const caseArtifactsStore: CaseAgentArtifactsStore = {
      buildCaseFile: async () => ({
        caseId,
        title: caseRecord.title,
        description: caseRecord.description,
        state: caseRecord.state,
        facts: [],
        openQuestions: [],
        hypotheses: [],
        decisions: [],
        evidence: [],
        recentMessages: messages.slice(-6),
        totalMessageCount: messages.length,
      }),
      listAllMessages: async () => messages,
      listClassifications: async () => classifications,
      appendMessage: async (input) => {
        const id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
        messages.push({
          id,
          senderRole: input.senderRole,
          content: input.content,
          createdAt: new Date().toISOString(),
        });
        return { id };
      },
      addEvidence: async () => ({ id: 'cccccccc-cccc-4ccc-8ccc-000000000001' }),
      recordClassification: async (input) => {
        for (const c of classifications) c.isCurrent = false;
        const id = `dddddddd-dddd-4ddd-8ddd-${String(classifications.length + 1).padStart(12, '0')}`;
        classifications.push({
          id,
          category: input.category,
          rationale: input.rationale,
          evidenceIds: input.evidenceIds,
          confidence: input.confidence,
          whatWouldChangeDecision: input.whatWouldChangeDecision,
          isCurrent: true,
          supersedesId: classifications.at(-1)?.id ?? null,
          createdBy: input.createdBy,
          createdAt: new Date().toISOString(),
        });
        if (input.overrideFeedback) {
          overrideFeedbacks.push({
            reason: input.overrideFeedback.reason,
            category: input.category,
          });
        }
        return { id };
      },
    };

    const app = createApp({
      env: testEnv,
      logger: createLogger('api', 'silent'),
      checkDatabaseHealth: async () => ({ status: 'up', pgvector: true }),
      usersStore,
      auditWriter,
      casesStore,
      caseArtifactsStore,
      enqueueCaseAgent: async (payload) => {
        enqueued.push(payload);
      },
    });

    const reqAgent = request.agent(app);
    await reqAgent
      .post('/api/v1/auth/login')
      .send({ email: 'req@resolveai.local', password: 'ResolveAI!123' });

    const engAgent = request.agent(app);
    await engAgent
      .post('/api/v1/auth/login')
      .send({ email: 'eng@resolveai.local', password: 'ResolveAI!123' });

    const msgRes = await reqAgent
      .post(`/api/v1/cases/${caseId}/messages`)
      .send({ content: 'It happened at 19:30 IST.' });
    expect(msgRes.status).toBe(201);
    expect(enqueued.at(-1)?.trigger).toBe('message');

    // Requesters cannot override classification
    const forbiddenOverride = await reqAgent
      .post(`/api/v1/cases/${caseId}/classification/override`)
      .send({ category: 'config_or_operational', reason: 'Requester should be blocked' });
    expect(forbiddenOverride.status).toBe(403);

    // Engineer adds evidence -> enqueues re-classification trigger
    const evRes = await engAgent.post(`/api/v1/cases/${caseId}/evidence`).send({
      sourceType: 'doc',
      sourceRef: 'BUSINESS_RULES.md',
      title: 'RBI 7 PM rule',
      summary: 'Intentional compliance policy',
      content: 'Calls prohibited after 7 PM IST.',
    });
    expect(evRes.status).toBe(201);
    expect(enqueued.at(-1)?.trigger).toBe('evidence');

    // Engineer overrides classification -> stores feedback
    const overrideRes = await engAgent
      .post(`/api/v1/cases/${caseId}/classification/override`)
      .send({
        category: 'config_or_operational',
        reason: 'Matches documented RBI 7 PM calling compliance rule',
      });
    expect(overrideRes.status).toBe(201);
    expect(overrideFeedbacks).toHaveLength(1);
    expect(overrideFeedbacks[0]?.category).toBe('config_or_operational');
  });
});
