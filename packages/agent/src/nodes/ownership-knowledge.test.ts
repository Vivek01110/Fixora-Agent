import { describe, expect, it } from 'vitest';
import type {
  CaseClassification,
  CaseState,
  DuplicateCandidate,
  KnowledgeSearchResult,
} from '@resolveai/shared';
import { buildCaseAgentGraph, createMemoryCheckpointer, invokeCaseAgentThread } from '../graph/case-graph.js';
import { FakeLlmTransport, ResilientLlmClient } from '../llm/index.js';
import type { AgentPersistenceAdapter } from './runtime.js';

function createOwnershipHarness(options: {
  caseId: string;
  title: string;
  description: string;
  initialState?: CaseState;
  candidates?: DuplicateCandidate[];
  knowledge?: KnowledgeSearchResult;
}) {
  let state: CaseState = options.initialState ?? 'intake';
  let linkedCanonicalId: string | null = null;
  let lastClassification: CaseClassification | null = null;
  const followUps: Array<{ idempotencyKey: string; followUpType: string; prompt: string }> = [];
  const notifications: Array<{ idempotencyKey: string; title: string }> = [];

  const adapter: AgentPersistenceAdapter = {
    buildCaseFile: async () => ({
      caseId: options.caseId,
      title: options.title,
      description: options.description,
      state,
      facts: [],
      openQuestions: [],
      hypotheses: [],
      decisions: [],
      evidence: [],
      recentMessages: [
        {
          id: '11111111-1111-4111-8111-000000000001',
          senderRole: 'requester',
          content: options.description,
          createdAt: '2026-12-13T09:00:00.000Z',
        },
      ],
      totalMessageCount: 2,
    }),
    recordIntakeTurn: async () => undefined,
    recordClassification: async (input) => {
      lastClassification = input.category;
      return { id: '22222222-2222-4222-8222-000000000001' };
    },
    transitionCaseState: async (input) => {
      state = input.toState;
    },
    appendAgentMessage: async () => ({ id: '33333333-3333-4333-8333-000000000001' }),
    findDuplicateCandidates: async () => options.candidates ?? [],
    linkDuplicate: async (input) => {
      linkedCanonicalId = input.canonicalCaseId;
      return {
        canonicalCaseId: input.canonicalCaseId,
        canonicalCaseNumber: 'RES-9001',
        canonicalTitle: 'Collection dashboard retry double-count',
        matchingEvidence: input.matchingEvidence,
      };
    },
    searchKnowledge: async (query) =>
      options.knowledge ?? { query, hits: [], unresolvedConflicts: [] },
    listTicketsForCase: async () => [
      {
        id: '44444444-4444-4444-8444-000000000001',
        externalId: 'PR-12',
        externalUrl: null,
        title: 'Deduplicate retried payments',
        description: 'Skip retry rows in dashboard summary',
        status: 'done',
        acceptanceCriteria: ['Dashboard excludes duplicate retry entries'],
        dependsOnTicketIds: [],
        approvalId: null,
        createdAt: '2026-12-13T09:00:00.000Z',
      },
    ],
    createFollowUp: async (item) => {
      if (!followUps.some((f) => f.idempotencyKey === item.idempotencyKey)) {
        followUps.push(item);
      }
    },
    sendNotification: async (notif) => {
      if (!notifications.some((n) => n.idempotencyKey === notif.idempotencyKey)) {
        notifications.push(notif);
      }
    },
  };

  return {
    adapter,
    getState: () => state,
    getLinkedCanonicalId: () => linkedCanonicalId,
    getLastClassification: () => lastClassification,
    followUps,
    notifications,
  };
}

function makeLlm(): ResilientLlmClient {
  return new ResilientLlmClient(
    { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
    new FakeLlmTransport(),
  );
}

describe('Phase 7 Duplicate Detection, Human Corrections, and Verification Node', () => {
  it('links repeated report to an open earlier case with evidence', async () => {
    const openCanonicalId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010';
    const h = createOwnershipHarness({
      caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000011',
      title: 'Dashboard totals double counted on payment retries',
      description: '2026-12-12 dashboard numbers show payment retries counted twice.',
      initialState: 'triage',
      candidates: [
        {
          caseId: openCanonicalId,
          caseNumber: 'RES-9001',
          title: 'Collection dashboard retry double-count',
          description: 'Payment retries counted twice on dashboard',
          state: 'investigating',
          closedAt: null,
          similarityScore: 0.72,
        },
      ],
    });
    const graph = buildCaseAgentGraph({ llm: makeLlm(), persistence: h.adapter }, createMemoryCheckpointer());
    await invokeCaseAgentThread(graph, { caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000011', trigger: 'evidence' });
    expect(h.getLastClassification()).toBe('duplicate');
    expect(h.getLinkedCanonicalId()).toBe(openCanonicalId);
  });

  it('does NOT mark recurrence after closure as a duplicate', async () => {
    const closedCaseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020';
    const h = createOwnershipHarness({
      caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000021',
      title: 'Dashboard totals double counted on payment retries again',
      description: '2026-12-13 error: dashboard retries returned after fix was closed.',
      initialState: 'triage',
      candidates: [
        {
          caseId: closedCaseId,
          caseNumber: 'RES-8888',
          title: 'Collection dashboard retry double-count',
          description: 'Payment retries counted twice on dashboard',
          state: 'closed',
          closedAt: '2026-12-10T10:00:00.000Z',
          similarityScore: 0.85,
        },
      ],
    });
    const graph = buildCaseAgentGraph({ llm: makeLlm(), persistence: h.adapter }, createMemoryCheckpointer());
    await invokeCaseAgentThread(graph, { caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000021', trigger: 'evidence' });
    expect(h.getLinkedCanonicalId()).toBeNull();
    expect(h.getLastClassification()).toBe('bug');
  });

  it('changes classification when a human_correction knowledge item is retrieved', async () => {
    const h = createOwnershipHarness({
      caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000031',
      title: 'Dialer throttling errors during evening window',
      description: '2026-12-13 error: dialer throttles evening outbound batches.',
      initialState: 'triage',
      knowledge: {
        query: 'Dialer throttling',
        hits: [
          {
            id: 'cccccccc-cccc-4ccc-8ccc-000000000001',
            sourceType: 'human_correction',
            sourceId: 'corr-1',
            source: 'override:RES-101',
            title: 'Human override to config_or_operational',
            content: 'Corrected label: config_or_operational. Reason: Evening dialer cap is an intentional rate setting.',
            status: 'active',
            isApproved: true,
            supersedesId: null,
            conflictWithId: null,
            sourceDate: '2026-12-12T10:00:00.000Z',
          },
        ],
        unresolvedConflicts: [],
      },
    });
    const graph = buildCaseAgentGraph({ llm: makeLlm(), persistence: h.adapter }, createMemoryCheckpointer());
    await invokeCaseAgentThread(graph, { caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000031', trigger: 'evidence' });
    expect(h.getLastClassification()).toBe('config_or_operational');
  });

  it('transitions in_delivery to verifying and requests requester confirmation idempotently', async () => {
    const h = createOwnershipHarness({
      caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000041',
      title: 'Collection retry bug',
      description: 'Retries counted twice on dashboard.',
      initialState: 'in_delivery',
    });
    const graph = buildCaseAgentGraph({ llm: makeLlm(), persistence: h.adapter }, createMemoryCheckpointer());
    await invokeCaseAgentThread(graph, { caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000041', trigger: 'verify' });
    await invokeCaseAgentThread(graph, { caseId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000041', trigger: 'verify' });
    expect(h.getState()).toBe('verifying');
    expect(h.followUps).toHaveLength(1);
    expect(h.notifications).toHaveLength(1);
  });
});
