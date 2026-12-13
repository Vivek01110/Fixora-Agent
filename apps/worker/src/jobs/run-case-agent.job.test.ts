import { describe, expect, it } from 'vitest';
import {
  buildCaseAgentGraph,
  createMemoryCheckpointer,
  FakeLlmTransport,
  ResilientLlmClient,
  type AgentPersistenceAdapter,
} from '@resolveai/agent';
import { createLogger, WORKER_QUEUES } from '@resolveai/shared';
import { handleRunCaseAgentJob, registerRunCaseAgentJob, type AgentBossLike } from './run-case-agent.job.js';

describe('run_case_agent worker job', () => {
  it('registers queue and executes LangGraph thread for valid job payload', async () => {
    const logger = createLogger('worker', 'silent');
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    const fakeLlm = new ResilientLlmClient(
      {
        LLM_SMALL_MODEL: 'gpt-4o-mini',
        LLM_STRONG_MODEL: 'gpt-4o',
        LLM_TIMEOUT_MS: 5_000,
        LLM_MAX_RETRIES: 0,
      },
      new FakeLlmTransport(),
    );

    const persistence: AgentPersistenceAdapter = {
      buildCaseFile: async () => ({
        caseId,
        title: 'Vague dashboard issue',
        description: 'Dashboard broken',
        state: 'intake',
        facts: [],
        openQuestions: [],
        hypotheses: [],
        decisions: [],
        evidence: [],
        recentMessages: [],
        totalMessageCount: 1,
      }),
      recordIntakeTurn: async () => undefined,
      recordClassification: async () => ({ id: '11111111-1111-4111-8111-111111111111' }),
      transitionCaseState: async () => undefined,
    };

    const graph = buildCaseAgentGraph({ llm: fakeLlm, persistence }, createMemoryCheckpointer());
    const queues: string[] = [];
    let workerCb: ((jobs: Array<{ id: string; data: unknown }>) => Promise<void>) | undefined;

    const mockBoss: AgentBossLike = {
      createQueue: async (name) => {
        queues.push(name);
      },
      work: async (_name, handler) => {
        workerCb = handler;
        return 'sub-1';
      },
    };

    await registerRunCaseAgentJob(mockBoss, graph, logger);
    expect(queues).toEqual([WORKER_QUEUES.RUN_CASE_AGENT]);
    expect(workerCb).toBeDefined();

    const state = await handleRunCaseAgentJob(
      { id: 'job-agent-1', data: { caseId, trigger: 'created' } },
      graph,
      logger,
    );
    expect(state.caseId).toBe(caseId);
    expect(state.intakeOutput?.questions.length).toBeGreaterThan(0);
  });
});
