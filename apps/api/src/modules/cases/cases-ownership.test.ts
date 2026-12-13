import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { ApiEnv } from '@resolveai/shared';
import { createApp } from '../../app.js';
import { buildEmptyCaseFile, type CaseAgentArtifactsStore, type CasesStore } from './cases.types.js';

const testEnv: ApiEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/resolveai',
  API_PORT: 4000,
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX: 100,
  JWT_SECRET: 'test-jwt-secret-key-at-least-32-chars',
  JWT_EXPIRES_IN: '1h',
  AUTH_COOKIE_NAME: 'resolveai_token',
};

function makeCookie(userId: string, role: 'requester' | 'engineer'): string {
  const token = jwt.sign(
    {
      sub: userId,
      email: `${role}@resolveai.local`,
      role,
      name: role === 'requester' ? 'Riley Requester' : 'Eli Engineer',
    },
    testEnv.JWT_SECRET,
    { expiresIn: '1h' },
  );
  return `${testEnv.AUTH_COOKIE_NAME}=${token}`;
}

describe('Phase 7 API Ownership, Verification Reopen, Duplicate Unlink & Demo Clock', () => {
  it('supports requester verification reject -> reopened, ticket update, duplicate unlink, and demo advance-time', async () => {
    const caseId = '11111111-1111-4111-8111-000000000001';
    const requesterId = '22222222-2222-4222-8222-000000000001';
    const ticketId = '33333333-3333-4333-8333-000000000001';
    let state: 'verifying' | 'reopened' = 'verifying';
    const reqCookie = makeCookie(requesterId, 'requester');
    const engCookie = makeCookie('22222222-2222-4222-8222-000000000002', 'engineer');

    const casesStore: CasesStore = {
      createWithAudit: vi.fn(),
      listVisible: vi.fn().mockResolvedValue([]),
      findById: vi.fn().mockImplementation(async () => ({
        id: caseId,
        caseNumber: 'RES-7001',
        title: 'Duplicate retry bug',
        description: 'Dashboard double counts payment retries.',
        state,
        priority: 'high',
        requesterId,
        requesterName: 'Riley Requester',
        assigneeId: null,
        createdAt: '2026-12-13T08:00:00.000Z',
        updatedAt: '2026-12-13T09:00:00.000Z',
      })),
      transitionWithAudit: vi.fn(),
      getTimeline: vi.fn().mockResolvedValue([]),
    };

    const artifactsStore: CaseAgentArtifactsStore = {
      buildCaseFile: async () => buildEmptyCaseFile((await casesStore.findById(caseId))!),
      listAllMessages: async () => [],
      listClassifications: async () => [],
      appendMessage: vi.fn(),
      addEvidence: vi.fn(),
      recordClassification: vi.fn(),
      updateTicketStatus: vi.fn().mockResolvedValue({
        id: ticketId,
        externalId: null,
        externalUrl: null,
        title: 'Deduplicate retries',
        description: 'Skip retry duplicates',
        status: 'blocked',
        acceptanceCriteria: ['Counts settled once'],
        dependsOnTicketIds: [],
        approvalId: null,
        blockerReason: 'Awaiting schema sign-off',
        assignee: 'Eli Engineer',
        createdAt: '2026-12-13T08:30:00.000Z',
      }),
      unlinkDuplicate: vi.fn().mockResolvedValue(undefined),
      confirmOrReopenCase: vi.fn().mockImplementation(async (input) => {
        state = input.confirmed ? 'verifying' : 'reopened';
        return (await casesStore.findById(caseId))!;
      }),
      listProposals: async () => [
        {
          id: '44444444-4444-4444-8444-000000000001',
          caseId,
          faultFilePath: 'src/services/dashboard.service.ts',
          faultSummary: 'Retries counted alongside settled attempts.',
          proposedSolution: 'Filter settled records before summing.',
          proposedCode: 'export function getSummary() { return 1; }',
          unifiedDiff: '--- a/src/services/dashboard.service.ts\n+++ b/src/services/dashboard.service.ts',
          riskAssessment: 'Low risk',
          testOutput: 'PASS',
          testsPassed: true,
          status: 'proposed',
          prNumber: null,
          prUrl: null,
          createdAt: '2026-12-13T08:40:00.000Z',
        },
      ],
      applyProposalEdit: vi.fn().mockImplementation(async (input) => ({
        id: '44444444-4444-4444-8444-000000000002',
        caseId: input.caseId,
        faultFilePath: input.payload.targetFile,
        faultSummary: input.faultSummary,
        proposedSolution: input.payload.note ?? 'Engineer-adjusted solution patch.',
        proposedCode: input.payload.updatedContent,
        unifiedDiff: `--- a/${input.payload.targetFile}\n+++ b/${input.payload.targetFile}`,
        riskAssessment: null,
        testOutput: 'All tests passed',
        testsPassed: true,
        status: 'verified',
        prNumber: null,
        prUrl: null,
        createdAt: '2026-12-13T09:05:00.000Z',
      })),
    };

    const enqueue = vi.fn().mockResolvedValue(undefined);
    const app = createApp({
      env: testEnv,
      checkDatabaseHealth: vi.fn().mockResolvedValue(true),
      casesStore,
      caseArtifactsStore: artifactsStore,
      enqueueCaseAgent: enqueue,
      ownershipStore: {
        listNotificationsForUserOrRole: async () => [],
        markNotificationRead: async () => undefined,
        getDemoClockState: async () => ({ offsetHours: 0, simulatedNow: '2026-12-13T10:00:00.000Z' }),
        advanceDemoClockAndSweep: async (hours) => ({
          clock: { offsetHours: hours, simulatedNow: '2026-12-14T10:00:00.000Z' },
          sweep: {
            simulatedNow: '2026-12-14T10:00:00.000Z',
            followUpsCreated: 1,
            notificationsCreated: 2,
            escalationsTriggered: 0,
          },
        }),
        searchKnowledge: async (query) => ({ query, hits: [], unresolvedConflicts: [] }),
        resolveKnowledgeConflict: async () => undefined,
      },
    });
    app.use(cookieParser());

    const verifyFailRes = await request(app)
      .post(`/api/v1/cases/${caseId}/verify/confirm`)
      .set('Cookie', reqCookie)
      .send({ confirmed: false, comment: 'Issue still reproduces on CSV export' });
    expect(verifyFailRes.status).toBe(200);
    expect(verifyFailRes.body.case.state).toBe('reopened');
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ caseId, trigger: 'evidence' }));

    const ticketRes = await request(app)
      .patch(`/api/v1/cases/${caseId}/tickets/${ticketId}`)
      .set('Cookie', engCookie)
      .send({ status: 'blocked', blockerReason: 'Awaiting schema sign-off' });
    expect(ticketRes.status).toBe(200);
    expect(ticketRes.body.ticket.status).toBe('blocked');

    const unlinkRes = await request(app)
      .post(`/api/v1/cases/${caseId}/duplicate/unlink`)
      .set('Cookie', engCookie)
      .send({ reason: 'Different root cause on webhook timeout' });
    expect(unlinkRes.status).toBe(200);
    expect(unlinkRes.body.unlinked).toBe(true);

    const reqClockRes = await request(app)
      .post('/api/v1/demo/advance-time')
      .set('Cookie', reqCookie)
      .send({ hours: 24 });
    expect(reqClockRes.status).toBe(403);

    const engClockRes = await request(app)
      .post('/api/v1/demo/advance-time')
      .set('Cookie', engCookie)
      .send({ hours: 24 });
    expect(engClockRes.status).toBe(200);
    expect(engClockRes.body.sweep.followUpsCreated).toBe(1);

    const reqProposalRes = await request(app)
      .post(`/api/v1/cases/${caseId}/proposals/apply`)
      .set('Cookie', reqCookie)
      .send({
        targetFile: 'src/services/dashboard.service.ts',
        updatedContent: 'export function getSummary() { return 2; }',
      });
    expect(reqProposalRes.status).toBe(403);

    const engProposalRes = await request(app)
      .post(`/api/v1/cases/${caseId}/proposals/apply`)
      .set('Cookie', engCookie)
      .send({
        targetFile: 'src/services/dashboard.service.ts',
        updatedContent: 'export function getSummary() { return 2; }',
        note: 'Exclude failed retry attempts cleanly',
      });
    expect(engProposalRes.status).toBe(200);
    expect(engProposalRes.body.proposal.faultFilePath).toBe('src/services/dashboard.service.ts');
    expect(engProposalRes.body.proposal.status).toBe('verified');
  });
});
