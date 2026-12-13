import argon2 from 'argon2';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ConflictError,
  createLogger,
  type ApiEnv,
  type ApprovalRecord,
  type CaseSummary,
  type RunCaseAgentPayload,
  type StakeholderConflictRecord,
  type UserRole,
} from '@resolveai/shared';
import { createApp } from '../../app.js';
import type { AuthAuditWriter, AuthUserRecord, AuthUsersStore } from '../auth/auth.service.js';
import type { CaseAgentArtifactsStore, CasesStore } from './cases.types.js';

const testEnv: ApiEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://resolveai:secret@localhost:5432/resolveai',
  API_PORT: 4000,
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX: 200,
  JWT_SECRET: 'phase6-pm-api-test-secret-key-123',
  JWT_EXPIRES_IN: '1h',
  AUTH_COOKIE_NAME: 'resolveai_token',
};

describe('Phase 6 conflict resolution and PRD approval API endpoints', () => {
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
      makeUser('44444444-4444-4444-8444-444444444444', 'app@resolveai.local', 'App', 'approver'),
    ];
  });

  it('blocks approval while conflicts are open, enforces RBAC, and enqueues resume upon approval', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    const conflictId = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
    const approvalId = 'cccccccc-cccc-4ccc-8ccc-000000000001';
    const enqueued: RunCaseAgentPayload[] = [];

    const conflicts: StakeholderConflictRecord[] = [
      {
        id: conflictId,
        topic: 'Daily Collections Definition',
        stakeholderAName: 'Finance',
        stakeholderARole: 'finance',
        statementA: 'Settled cash only',
        recordedAAt: '2026-12-10T09:00:00.000Z',
        stakeholderBName: 'Operations',
        stakeholderBRole: 'operations',
        statementB: 'Gross attempts + PTP',
        recordedBAt: '2026-12-10T09:30:00.000Z',
        decisionOwnerRole: 'approver',
        status: 'open',
        resolutionOutcome: null,
        resolvedAt: null,
        createdAt: '2026-12-10T09:35:00.000Z',
      },
    ];
    const approval: ApprovalRecord = {
      id: approvalId,
      approvalType: 'prd_approval',
      targetType: 'prd_version',
      targetId: 'dddddddd-dddd-4ddd-8ddd-000000000001',
      status: 'pending',
      requestedBy: 'agent',
      comment: null,
      createdAt: '2026-12-10T09:35:00.000Z',
      decidedAt: null,
    };
    const caseRecord: CaseSummary = {
      id: caseId,
      caseNumber: 'RES-6001',
      title: 'Conflicting reporting definitions',
      description: 'Finance vs Ops mismatch',
      state: 'specifying',
      priority: 'high',
      requesterId: '11111111-1111-4111-8111-111111111111',
      requesterName: 'Req',
      assigneeId: null,
      createdAt: '2026-12-10T09:00:00.000Z',
      updatedAt: '2026-12-10T09:00:00.000Z',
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
        recentMessages: [],
        totalMessageCount: 0,
      }),
      listAllMessages: async () => [],
      listClassifications: async () => [],
      listConflicts: async () => conflicts,
      countOpenConflicts: async () => conflicts.filter((c) => c.status === 'open').length,
      resolveConflict: async (input) => {
        const found = conflicts.find((c) => c.id === input.conflictId);
        if (found) {
          found.status = 'resolved';
          found.resolutionOutcome = input.resolutionOutcome;
        }
      },
      listApprovals: async () => [approval],
      decideApproval: async (input) => {
        if (input.action === 'approve' && conflicts.some((c) => c.status === 'open')) {
          throw new ConflictError('Unresolved stakeholder conflicts block PRD approval');
        }
        approval.status = input.action === 'approve' ? 'approved' : 'rejected';
        approval.comment = input.comment;
        return approval;
      },
      appendMessage: async () => ({ id: 'eeeeeeee-eeee-4eee-8eee-000000000001' }),
      addEvidence: async () => ({ id: 'eeeeeeee-eeee-4eee-8eee-000000000002' }),
      recordClassification: async () => ({ id: 'eeeeeeee-eeee-4eee-8eee-000000000003' }),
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

    const eng = request.agent(app);
    await eng.post('/api/v1/auth/login').send({ email: 'eng@resolveai.local', password: 'ResolveAI!123' });

    const approver = request.agent(app);
    await approver.post('/api/v1/auth/login').send({ email: 'app@resolveai.local', password: 'ResolveAI!123' });

    // Engineer cannot resolve conflict or approve PRD
    expect(
      (
        await eng
          .post(`/api/v1/cases/${caseId}/conflicts/${conflictId}/resolve`)
          .send({ resolutionOutcome: 'Pick one' })
      ).status,
    ).toBe(403);
    expect(
      (
        await eng
          .post(`/api/v1/cases/${caseId}/approvals/${approvalId}/decide`)
          .send({ action: 'approve', comment: 'LGTM' })
      ).status,
    ).toBe(403);

    // Approver blocked from approving while conflict is open (409)
    const blockedApprove = await approver
      .post(`/api/v1/cases/${caseId}/approvals/${approvalId}/decide`)
      .send({ action: 'approve', comment: 'Trying early' });
    expect(blockedApprove.status).toBe(409);

    // Approver resolves conflict -> enqueues specify
    const resolveRes = await approver
      .post(`/api/v1/cases/${caseId}/conflicts/${conflictId}/resolve`)
      .send({ resolutionOutcome: 'Keep both metrics separated by department' });
    expect(resolveRes.status).toBe(200);
    expect(enqueued.at(-1)?.trigger).toBe('specify');

    // Now approval succeeds and enqueues resume with approvalDecision
    const approveRes = await approver
      .post(`/api/v1/cases/${caseId}/approvals/${approvalId}/decide`)
      .send({ action: 'approve', comment: 'Approved for ticket creation' });
    expect(approveRes.status).toBe(200);
    expect(enqueued.at(-1)?.trigger).toBe('resume');
    expect(enqueued.at(-1)?.approvalResume?.action).toBe('approve');
  });
});
