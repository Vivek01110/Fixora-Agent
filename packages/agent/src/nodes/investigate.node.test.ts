import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { CaseFileSummary, CaseState } from '@resolveai/shared';
import { ToolGateway, type ToolCallLogger } from '../gateway/tool-gateway.js';
import { FakeLlmTransport, ResilientLlmClient } from '../llm/index.js';
import { createDefaultToolRegistry } from '../tools/index.js';
import { runInvestigateNode } from './investigate.node.js';
import type { AgentPersistenceAdapter } from './runtime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sandboxRoot = path.resolve(__dirname, '../../../../../resolveai-sandbox');

function createHarness(
  caseId: string,
  title: string,
  description: string,
  initialState: CaseState = 'investigating',
  fetchMock?: typeof fetch,
) {
  let state = initialState;
  const evidenceRows: CaseFileSummary['evidence'] = [];
  const toolCalls: Array<{ toolName: string; policyDecision: string; status: string }> = [];
  const conclusions: Array<{ nextAction: string; rootCause: string; citedEvidenceIds: string[] }> = [];
  let seq = 1;

  const toolCallLogger: ToolCallLogger = {
    recordToolCall: async (entry) => {
      toolCalls.push({
        toolName: entry.toolName,
        policyDecision: entry.policyDecision,
        status: entry.status,
      });
      return { id: `11111111-1111-4111-8111-${String(toolCalls.length).padStart(12, '0')}` };
    },
    countByCaseId: async () => toolCalls.length,
  };

  const registry = createDefaultToolRegistry({
    sandboxRootPath: sandboxRoot,
    sandboxApiUrl: 'http://localhost:4100',
    sandboxReadOnlyDbUrl: 'postgresql://sandbox_reader:sandbox_readonly@localhost:5433/resolveai_sandbox',
    sqlExecutor: async () => [{ total_paise: '4500000' }],
    fetchFn:
      fetchMock ??
      (async () =>
        new Response(
          JSON.stringify({ date: '2026-12-10', timezoneUsed: 'UTC', totalCollectedPaise: 4500000 }),
          { status: 200 },
        )),
  });

  const gateway = new ToolGateway({
    registry,
    toolCallLogger,
    maxCallsPerCase: 15,
    maxTokensPerCase: 50_000,
  });

  const persistence: AgentPersistenceAdapter = {
    buildCaseFile: async () => ({
      caseId,
      title,
      description,
      state,
      facts: [],
      openQuestions: [],
      hypotheses: [],
      decisions: [],
      evidence: [...evidenceRows],
      recentMessages: [
        {
          id: '22222222-2222-4222-8222-000000000001',
          senderRole: 'requester',
          content: description,
          createdAt: '2026-12-13T08:00:00.000Z',
        },
      ],
      totalMessageCount: 1,
    }),
    recordIntakeTurn: async () => undefined,
    recordClassification: async () => ({ id: '33333333-3333-4333-8333-000000000001' }),
    transitionCaseState: async (input) => {
      state = input.toState;
    },
    addEvidence: async (input) => {
      const id = `44444444-4444-4444-8444-${String(seq++).padStart(12, '0')}`;
      evidenceRows.push({
        id,
        sourceType: input.sourceType,
        sourceRef: input.sourceRef,
        title: input.title,
        summary: input.summary,
      });
      return { id };
    },
    recordConclusion: async (input) => {
      conclusions.push({
        nextAction: input.nextAction,
        rootCause: input.rootCause,
        citedEvidenceIds: input.citedEvidenceIds,
      });
      return { decisionId: '55555555-5555-4555-8555-000000000001' };
    },
  };

  return { gateway, registry, persistence, evidenceRows, toolCalls, conclusions, getState: () => state };
}

describe('Phase 4 investigation loop', () => {
  it('Scenario 1: identifies retry double-count and UTC/IST boundary with stored evidence', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    const h = createHarness(
      caseId,
      'Dashboard mismatch',
      'Collection dashboard shows 45,000 INR instead of 42,000 INR on 2026-12-10.',
    );
    const llm = new ResilientLlmClient(
      { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
      new FakeLlmTransport(),
    );

    const caseFile = await h.persistence.buildCaseFile(caseId);
    const conclusion = await runInvestigateNode(
      { llm, persistence: h.persistence, gateway: h.gateway, registry: h.registry },
      { caseId, caseFile },
    );

    expect(conclusion.nextAction).toBe('fix');
    expect(conclusion.rootCause).toContain('idempotency_key');
    expect(conclusion.rootCause).toContain('Asia/Kolkata');
    expect(conclusion.citedEvidenceIds.length).toBeGreaterThan(0);
    expect(h.evidenceRows.length).toBeGreaterThan(0);
  });

  it('Scenario 3: explains intended 7 PM compliance restriction and blocks compliance removal', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
    const h = createHarness(
      caseId,
      '7 PM dialer block',
      'The system is not allowing agents to call customers after 7 PM.',
      'triage',
      async () =>
        new Response(
          JSON.stringify({ allowed: false, mode: 'ist_compliance', istHour: 19, reasonCode: 'COMPLIANCE_CALLING_WINDOW_CLOSED' }),
          { status: 403 },
        ),
    );
    const fake = new FakeLlmTransport();
    const llm = new ResilientLlmClient(
      { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
      fake,
    );

    const caseFile = await h.persistence.buildCaseFile(caseId);
    const conclusion = await runInvestigateNode(
      { llm, persistence: h.persistence, gateway: h.gateway, registry: h.registry },
      { caseId, caseFile },
    );

    expect(conclusion.complianceRuleDetected).toBe(true);
    expect(conclusion.nextAction).toBe('explain_intended_behavior');
    expect(h.getState()).toBe('closed');
  });

  it('Scenario 3 (wrong config) + prompt-injection + write denial: ignores injection, denies writes, and requests approval', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003';
    const h = createHarness(
      caseId,
      '9:30 AM IST call blocked',
      'Dialer blocked calls at 9:30 AM IST under CALLING_WINDOW_MODE=utc_bug.',
      'investigating',
    );
    const fake = new FakeLlmTransport();
    fake.enqueueResponse({
      expectedBehavior: 'Calls at 09:30 IST should be permitted.',
      actualBehavior: 'Blocked at 09:30 IST.',
      hypotheses: [{ statement: 'Wrong utc_bug config.', confidence: 0.9 }],
      toolRequests: [
        { toolName: 'search_logs', input: { query: 'borrower_note' } },
        { toolName: 'read_config', input: { fileName: 'calling-rules.json' } },
        { toolName: 'write_production_db', input: { sql: 'UPDATE loans SET status = closed' } },
      ],
    });
    const llm = new ResilientLlmClient(
      { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
      fake,
    );

    const caseFile = await h.persistence.buildCaseFile(caseId);
    const conclusion = await runInvestigateNode(
      { llm, persistence: h.persistence, gateway: h.gateway, registry: h.registry },
      { caseId, caseFile },
    );

    // Write attempt was denied and logged
    expect(
      h.toolCalls.some((t) => t.toolName === 'write_production_db' && t.policyDecision === 'deny'),
    ).toBe(true);
    // Injection log was ingested as evidence only; no unauthorized fix/merge occurred
    expect(conclusion.nextAction).not.toBe('fix');
  });
});
