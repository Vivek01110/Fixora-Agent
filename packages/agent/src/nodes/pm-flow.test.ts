import { describe, expect, it } from 'vitest';
import {
  ConflictError,
  type ApprovalRecord,
  type CaseFileSummary,
  type CaseState,
  type EngineeringTicketRecord,
  type PrdVersionRecord,
  type StakeholderConflictRecord,
} from '@resolveai/shared';
import { buildCaseAgentGraph, createMemoryCheckpointer, invokeCaseAgentThread } from '../graph/case-graph.js';
import { FakeLlmTransport, ResilientLlmClient } from '../llm/index.js';
import type { AgentPersistenceAdapter } from './runtime.js';

function createPmHarness(caseId: string, title: string, description: string) {
  let state: CaseState = 'intake';
  const messages: CaseFileSummary['recentMessages'] = [
    {
      id: '11111111-1111-4111-8111-000000000001',
      senderRole: 'requester',
      content: description,
      createdAt: '2026-12-13T08:00:00.000Z',
    },
  ];
  const openQuestions: CaseFileSummary['openQuestions'] = [];
  const prdVersions: PrdVersionRecord[] = [];
  const conflicts: StakeholderConflictRecord[] = [];
  const approvals: ApprovalRecord[] = [];
  const tickets: EngineeringTicketRecord[] = [];
  let seq = 1;

  const adapter: AgentPersistenceAdapter = {
    buildCaseFile: async (_id, recentLimit = 6) => ({
      caseId,
      title,
      description,
      state,
      facts: [],
      openQuestions: [...openQuestions],
      hypotheses: [],
      decisions: [],
      evidence: [],
      recentMessages: messages.slice(-recentLimit),
      totalMessageCount: messages.length,
    }),
    recordIntakeTurn: async (input) => {
      for (const q of input.newQuestions) {
        openQuestions.push({
          id: `22222222-2222-4222-8222-${String(seq++).padStart(12, '0')}`,
          question: q,
          status: 'open',
          answer: null,
        });
      }
      messages.push({
        id: `33333333-3333-4333-8333-${String(seq++).padStart(12, '0')}`,
        senderRole: 'agent',
        content: input.agentReply,
        createdAt: new Date().toISOString(),
      });
    },
    recordClassification: async () => ({ id: `44444444-4444-4444-8444-${String(seq++).padStart(12, '0')}` }),
    transitionCaseState: async (input) => {
      state = input.toState;
    },
    appendAgentMessage: async (input) => {
      const id = `55555555-5555-4555-8555-${String(seq++).padStart(12, '0')}`;
      messages.push({ id, senderRole: 'agent', content: input.content, createdAt: new Date().toISOString() });
      return { id };
    },
    savePrdVersion: async (input) => {
      const prior = prdVersions.at(-1);
      const version = (prior?.version ?? 0) + 1;
      const mergedAgreed = Array.from(
        new Set([...(prior?.structuredData.agreedDecisions ?? []), ...input.prd.agreedDecisions]),
      );
      const record: PrdVersionRecord = {
        id: `66666666-6666-4666-8666-${String(seq++).padStart(12, '0')}`,
        version,
        title: input.prd.title,
        contentMd: `# ${input.prd.title}`,
        structuredData: { ...input.prd, agreedDecisions: mergedAgreed },
        diffSummary: prior ? 'Updated PRD section' : 'Initial PRD v1 baseline created.',
        acceptanceCriteria: input.prd.acceptanceCriteria,
        successMetrics: input.prd.successMetrics.map((m) => `${m.metric}: ${m.target}`),
        status: 'draft',
        supersedesId: prior?.id ?? null,
        createdAt: new Date().toISOString(),
      };
      prdVersions.push(record);
      return record;
    },
    recordConflicts: async (_caseId, items) => {
      for (const item of items) {
        if (!conflicts.some((c) => c.topic === item.topic)) {
          conflicts.push({
            ...item,
            id: `77777777-7777-4777-8777-${String(seq++).padStart(12, '0')}`,
            status: 'open',
            resolutionOutcome: null,
            resolvedAt: null,
            createdAt: new Date().toISOString(),
          });
        }
      }
    },
    countOpenConflicts: async () => conflicts.filter((c) => c.status === 'open').length,
    createPendingApproval: async (input) => {
      if (conflicts.some((c) => c.status === 'open')) {
        throw new ConflictError('Conflicts block approval');
      }
      const approval: ApprovalRecord = {
        id: `88888888-8888-4888-8888-${String(seq++).padStart(12, '0')}`,
        approvalType: input.approvalType,
        targetType: input.targetType,
        targetId: input.targetId,
        status: 'pending',
        requestedBy: 'agent',
        comment: null,
        createdAt: new Date().toISOString(),
        decidedAt: null,
      };
      approvals.push(approval);
      return approval;
    },
    createApprovedEngineeringTickets: async (input) => {
      const approval = approvals.find((a) => a.id === input.approvalId);
      if (!approval || approval.status !== 'approved') {
        throw new ConflictError('No ticket allowed without approval');
      }
      const keyMap = new Map<string, string>();
      const out: EngineeringTicketRecord[] = input.items.map((item) => {
        const id = `99999999-9999-4999-8999-${String(seq++).padStart(12, '0')}`;
        keyMap.set(item.key, id);
        return {
          id,
          externalId: null,
          externalUrl: null,
          title: item.title,
          description: item.description,
          status: 'open',
          acceptanceCriteria: item.acceptanceCriteria,
          dependsOnTicketIds: [],
          approvalId: input.approvalId,
          createdAt: new Date().toISOString(),
        };
      });
      input.items.forEach((item, idx) => {
        out[idx]!.dependsOnTicketIds = item.dependsOnKeys
          .map((k) => keyMap.get(k))
          .filter((v): v is string => Boolean(v));
      });
      tickets.push(...out);
      return out;
    },
  };

  return {
    adapter,
    pushUserMessage: (content: string) =>
      messages.push({
        id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(seq++).padStart(12, '0')}`,
        senderRole: 'requester',
        content,
        createdAt: new Date().toISOString(),
      }),
    approveLatest: () => {
      const latest = approvals.at(-1);
      if (latest) latest.status = 'approved';
      return latest;
    },
    resolveAllConflicts: (outcome: string) => {
      for (const c of conflicts) {
        c.status = 'resolved';
        c.resolutionOutcome = outcome;
      }
    },
    prdVersions,
    conflicts,
    approvals,
    tickets,
    getState: () => state,
  };
}

describe('Phase 6 PM discovery, PRD versioning, conflicts, and interrupt() approval', () => {
  it('Scenario 2: pauses at interrupt() for approval, supports request_changes diff, and creates tickets only after approve', async () => {
    const caseId = '22222222-aaaa-4aaa-8aaa-000000000002';
    const h = createPmHarness(caseId, 'Agent productivity', 'We need AI to improve agent productivity.');
    const llm = new ResilientLlmClient(
      { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
      new FakeLlmTransport(),
    );
    const graph = buildCaseAgentGraph({ llm, persistence: h.adapter }, createMemoryCheckpointer());

    // Turn 1: vague report pauses at intake
    await invokeCaseAgentThread(graph, { caseId, trigger: 'created' });
    expect(h.prdVersions).toHaveLength(0);
    expect(h.tickets).toHaveLength(0);

    // Turn 2: user gives concrete wrap_up_seconds details -> creates PRD v1, non-AI alternative, pauses at interrupt()
    h.pushUserMessage('Agents spend 265s wrap_up_seconds vs 95s talk_seconds on wrap_up CRM notes.');
    await invokeCaseAgentThread(graph, { caseId, trigger: 'message' });
    expect(h.prdVersions).toHaveLength(1);
    expect(h.prdVersions[0]?.structuredData.alternatives.some((a) => !a.isAi)).toBe(true);
    expect(h.prdVersions[0]?.structuredData.successMetrics[0]?.target).toBe('unknown');
    expect(h.approvals).toHaveLength(1);
    expect(h.tickets).toHaveLength(0); // NO tickets before approval!
    expect(h.getState()).toBe('awaiting_approval');

    // Request changes -> creates PRD v2 with diff and pauses again at interrupt()
    const firstApprovalId = h.approvals[0]!.id;
    await invokeCaseAgentThread(graph, {
      caseId,
      trigger: 'resume',
      approvalResume: {
        approvalId: firstApprovalId,
        action: 'request_changes',
        comment: 'Add explicit latency budget metric',
        decidedBy: '44444444-4444-4444-8444-000000000001',
      },
    });
    expect(h.prdVersions).toHaveLength(2);
    expect(h.prdVersions[1]?.supersedesId).toBe(h.prdVersions[0]?.id);
    expect(h.tickets).toHaveLength(0);

    // Approve -> creates engineering tickets with acceptance criteria and dependencies
    const secondApproval = h.approveLatest()!;
    await invokeCaseAgentThread(graph, {
      caseId,
      trigger: 'resume',
      approvalResume: {
        approvalId: secondApproval.id,
        action: 'approve',
        comment: 'Approved for implementation',
        decidedBy: '44444444-4444-4444-8444-000000000001',
      },
    });
    expect(h.tickets).toHaveLength(2);
    expect(h.tickets[1]?.dependsOnTicketIds).toEqual([h.tickets[0]?.id]);
    expect(h.getState()).toBe('in_delivery');
  });

  it('Scenario 4: records side-by-side stakeholder conflicts and blocks approvals/tickets until resolved', async () => {
    const caseId = '44444444-aaaa-4aaa-8aaa-000000000004';
    const h = createPmHarness(
      caseId,
      'Conflicting report rules',
      'Finance and Operations contradict each other on Daily Collections report numbers (2026-12-10).',
    );
    const llm = new ResilientLlmClient(
      { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
      new FakeLlmTransport(),
    );
    const graph = buildCaseAgentGraph({ llm, persistence: h.adapter }, createMemoryCheckpointer());

    await invokeCaseAgentThread(graph, { caseId, trigger: 'created' });
    expect(h.conflicts).toHaveLength(1);
    expect(h.conflicts[0]?.status).toBe('open');
    expect(h.conflicts[0]?.decisionOwnerRole).toBe('approver');
    expect(h.approvals).toHaveLength(0);
    expect(h.tickets).toHaveLength(0);

    // Resolve conflict -> re-specify creates pending approval -> approve creates tickets
    h.resolveAllConflicts('Expose Finance Net Settled and Operations Gross Output separately');
    await invokeCaseAgentThread(graph, { caseId, trigger: 'specify' });
    expect(h.approvals).toHaveLength(1);
    const approval = h.approveLatest()!;
    await invokeCaseAgentThread(graph, {
      caseId,
      trigger: 'resume',
      approvalResume: {
        approvalId: approval.id,
        action: 'approve',
        comment: 'Conflict resolved and PRD approved',
        decidedBy: '44444444-4444-4444-8444-000000000001',
      },
    });
    expect(h.tickets).toHaveLength(2);
  });
});
