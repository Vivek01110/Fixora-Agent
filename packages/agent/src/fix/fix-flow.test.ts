import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Octokit } from '@octokit/rest';
import { describe, expect, it } from 'vitest';
import type { CaseFileSummary, CaseState, EscalationReport } from '@resolveai/shared';
import { FakeLlmTransport, ResilientLlmClient } from '../llm/index.js';
import { runFixNode } from '../nodes/fix.node.js';
import type { AgentPersistenceAdapter } from '../nodes/runtime.js';
import { createOctokitPrService } from './github-pr.js';
import { createThrowawayWorkspace } from './workspace-manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sandboxRoot = path.resolve(__dirname, '../../../../resolveai-sandbox');

function createFixTestPersistence(caseId: string, title: string, description: string) {
  let state: CaseState = 'investigating';
  const tickets: Array<{ externalId: string; externalUrl: string }> = [];
  const escalations: EscalationReport[] = [];
  const hypotheses: Array<{ statement: string }> = [];
  const evidence: CaseFileSummary['evidence'] = [
    {
      id: '44444444-4444-4444-8444-000000000001',
      sourceType: 'read_file',
      sourceRef: 'src/services/collections.service.ts',
      title: 'Dashboard SQL source',
      summary: 'Missing idempotency_key dedup and uses UTC day boundary.',
    },
  ];

  const adapter: AgentPersistenceAdapter = {
    buildCaseFile: async () => ({
      caseId,
      title,
      description,
      state,
      facts: [],
      openQuestions: [
        {
          id: '11111111-1111-4111-8111-000000000001',
          question: 'Are other dates affected?',
          status: 'open',
          answer: null,
        },
      ],
      hypotheses: [],
      decisions: [],
      evidence,
      recentMessages: [],
      totalMessageCount: 1,
    }),
    recordIntakeTurn: async () => undefined,
    recordClassification: async () => ({ id: '22222222-2222-4222-8222-000000000001' }),
    transitionCaseState: async (input) => {
      state = input.toState;
    },
    recordHypotheses: async (_id, items) => {
      for (const h of items) hypotheses.push({ statement: h.statement });
    },
    recordTicket: async (input) => {
      tickets.push({ externalId: input.externalId, externalUrl: input.externalUrl });
      return { id: '33333333-3333-4333-8333-000000000001' };
    },
    recordEscalationReport: async (report) => {
      escalations.push(report);
    },
  };

  return { adapter, tickets, escalations, hypotheses, getState: () => state };
}

function createFakeOctokit() {
  const openPrs: Array<{ number: number; html_url: string; head: string; title: string; body: string }> =
    [];
  const fakeOctokit = {
    rest: {
      pulls: {
        list: async ({ head }: { head: string }) => ({
          data: openPrs.filter((p) => p.head === head),
        }),
        create: async ({ title, body, head }: { title: string; body: string; head: string }) => {
          const pr = {
            number: 42,
            html_url: 'https://github.com/example/resolveai-sandbox/pull/42',
            head: `example:${head}`,
            title,
            body,
          };
          openPrs.push(pr);
          return { data: pr };
        },
        update: async () => ({ data: openPrs[0] }),
      },
    },
  } as unknown as Octokit;

  return { fakeOctokit, openPrs };
}

describe('Phase 5 Scenario 1 PR and Scenario 5 escalation', () => {
  it('Scenario 1: clones throwaway sandbox, verifies failing test first, patches, and opens PR', async () => {
    const caseId = '11111111-aaaa-4aaa-8aaa-000000000001';
    const store = createFixTestPersistence(
      caseId,
      'Dashboard mismatch',
      'Collection dashboard shows 45,000 INR instead of 42,000 INR on 2026-12-10.',
    );
    const llm = new ResilientLlmClient(
      { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
      new FakeLlmTransport(),
    );
    const { fakeOctokit, openPrs } = createFakeOctokit();
    const githubPr = createOctokitPrService(
      {
        GITHUB_TOKEN: 'ghp_fine_grained_test',
        GITHUB_SANDBOX_OWNER: 'example',
        GITHUB_SANDBOX_REPO: 'resolveai-sandbox',
        GITHUB_SANDBOX_BASE_BRANCH: 'main',
      },
      fakeOctokit,
    );

    let runnerCalls = 0;
    const caseFile = await store.adapter.buildCaseFile(caseId);
    const result = await runFixNode(
      {
        llm,
        persistence: store.adapter,
        fixRunner: {
          sandboxRootPath: sandboxRoot,
          maxAttempts: 2,
          githubPr,
          createWorkspace: createThrowawayWorkspace,
          runTests: async (dir) => {
            runnerCalls += 1;
            const fs = await import('node:fs');
            const content = fs.readFileSync(
              path.join(dir, 'src/services/collections.service.ts'),
              'utf8',
            );
            const fixed =
              content.includes('DISTINCT ON (idempotency_key)') &&
              content.includes("AT TIME ZONE 'Asia/Kolkata'");
            return {
              passed: fixed,
              exitCode: fixed ? 0 : 1,
              output: fixed ? 'PASS 4 tests' : 'FAIL expected Asia/Kolkata + DISTINCT ON',
              isolationMode: 'docker',
            };
          },
        },
      },
      {
        caseId,
        caseFile,
        investigation: {
          expectedBehavior: 'Deduplicated IST totals',
          actualBehavior: 'Double-counted retries in UTC',
          hypothesisVerdicts: [],
          rootCause: 'collections.service.ts lacks DISTINCT ON (idempotency_key) and uses UTC',
          citedEvidenceIds: ['44444444-4444-4444-8444-000000000001'],
          confidence: 0.93,
          nextAction: 'fix',
          complianceRuleDetected: false,
        },
      },
    );

    expect(runnerCalls).toBe(2);
    expect(result.outcome).toBe('pr_opened');
    expect(result.prNumber).toBe(42);
    expect(openPrs[0]?.body).toContain('### Cause');
    expect(openPrs[0]?.body).toContain('### Diff Summary');
    expect(store.getState()).toBe('awaiting_approval');
    expect(store.tickets).toHaveLength(1);
  });

  it('Scenario 5: fails twice, revises hypothesis, and escalates with report without claiming success', async () => {
    const caseId = '55555555-aaaa-4aaa-8aaa-000000000005';
    const store = createFixTestPersistence(
      caseId,
      'Payoff quote waiver bug',
      'Payoff quote on LN-1002 reduces principal when waiver exceeds accrued penalty.',
    );
    const llm = new ResilientLlmClient(
      { LLM_SMALL_MODEL: 'gpt-4o-mini', LLM_STRONG_MODEL: 'gpt-4o', LLM_TIMEOUT_MS: 5000, LLM_MAX_RETRIES: 0 },
      new FakeLlmTransport(),
    );
    const { fakeOctokit, openPrs } = createFakeOctokit();
    const githubPr = createOctokitPrService(
      {
        GITHUB_TOKEN: 'ghp_fine_grained_test',
        GITHUB_SANDBOX_OWNER: 'example',
        GITHUB_SANDBOX_REPO: 'resolveai-sandbox',
        GITHUB_SANDBOX_BASE_BRANCH: 'main',
      },
      fakeOctokit,
    );

    const caseFile = await store.adapter.buildCaseFile(caseId);
    const result = await runFixNode(
      {
        llm,
        persistence: store.adapter,
        fixRunner: {
          sandboxRootPath: sandboxRoot,
          maxAttempts: 2,
          githubPr,
          createWorkspace: createThrowawayWorkspace,
          runTests: async () => ({
            passed: false,
            exitCode: 1,
            output: 'FAIL expected penaltyDuePaise to be 0 and principalDuePaise to be 1970000',
            isolationMode: 'docker',
          }),
        },
      },
      { caseId, caseFile },
    );

    expect(result.outcome).toBe('escalated');
    expect(result.attempts).toBe(2);
    expect(openPrs).toHaveLength(0);
    expect(store.getState()).toBe('escalated');
    expect(store.escalations).toHaveLength(1);
    expect(store.escalations[0]?.attemptedDiffs).toHaveLength(2);
    expect(store.escalations[0]?.wrongAssumptions.length).toBeGreaterThan(0);
    expect(store.hypotheses.length).toBeGreaterThan(0);
  });
});
