import { describe, expect, it } from 'vitest';
import {
  type CaseClassification,
  type CaseFileSummary,
  type CaseState,
  type ClassificationRecord,
} from '@resolveai/shared';
import {
  buildBoundedCaseFilePrompt,
  buildCaseAgentGraph,
  createMemoryCheckpointer,
  FakeLlmTransport,
  invokeCaseAgentThread,
  ResilientLlmClient,
  type AgentPersistenceAdapter,
} from '../index.js';

function createInMemoryAgentPersistence(caseId: string) {
  let state: CaseState = 'intake';
  const facts: CaseFileSummary['facts'] = [];
  const openQuestions: CaseFileSummary['openQuestions'] = [];
  const evidence: CaseFileSummary['evidence'] = [];
  const messages: CaseFileSummary['recentMessages'] = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      senderRole: 'requester',
      content: 'The dashboard is not working.',
      createdAt: '2026-12-13T08:00:00.000Z',
    },
  ];
  const classifications: ClassificationRecord[] = [];
  let seq = 1;

  const adapter: AgentPersistenceAdapter = {
    buildCaseFile: async (_id, recentLimit = 6) => ({
      caseId,
      title: 'Dashboard issue',
      description: 'The dashboard is not working.',
      state,
      facts: [...facts],
      openQuestions: [...openQuestions],
      hypotheses: [],
      decisions: [],
      evidence: [...evidence],
      recentMessages: messages.slice(-recentLimit),
      totalMessageCount: messages.length,
    }),
    recordIntakeTurn: async (input) => {
      for (const f of input.facts) {
        facts.push({
          id: `22222222-2222-4222-8222-${String(seq++).padStart(12, '0')}`,
          factKey: f.factKey,
          value: f.value,
          source: f.source,
          confidence: 0.9,
        });
      }
      for (const q of input.newQuestions) {
        openQuestions.push({
          id: `33333333-3333-4333-8333-${String(seq++).padStart(12, '0')}`,
          question: q,
          status: 'open',
          answer: null,
        });
      }
      messages.push({
        id: `44444444-4444-4444-8444-${String(seq++).padStart(12, '0')}`,
        senderRole: 'agent',
        content: input.agentReply,
        createdAt: new Date().toISOString(),
      });
    },
    recordClassification: async (input) => {
      for (const c of classifications) {
        c.isCurrent = false;
      }
      const id = `55555555-5555-4555-8555-${String(seq++).padStart(12, '0')}`;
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
      return { id };
    },
    transitionCaseState: async (input) => {
      state = input.toState;
    },
  };

  return {
    adapter,
    pushMessage: (content: string) => {
      messages.push({
        id: `66666666-6666-4666-8666-${String(seq++).padStart(12, '0')}`,
        senderRole: 'requester',
        content,
        createdAt: new Date().toISOString(),
      });
    },
    pushEvidence: (id: string, title: string, summary: string) => {
      evidence.push({ id, sourceType: 'log', sourceRef: 'logs/app.log', title, summary });
    },
    getState: () => state,
    getOpenQuestions: () => openQuestions,
    getClassifications: () => classifications,
  };
}

describe('Case File builder and LangGraph agent workflow', () => {
  it('truncates older messages beyond recent window in Case File prompt', () => {
    const manyMessages = Array.from({ length: 12 }, (_, idx) => ({
      id: `77777777-7777-4777-8777-${String(idx + 1).padStart(12, '0')}`,
      senderRole: 'requester',
      content: `Message number ${idx + 1}`,
      createdAt: '2026-12-13T08:00:00.000Z',
    }));

    const prompt = buildBoundedCaseFilePrompt(
      {
        caseId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
        title: 'Test',
        description: 'Desc',
        state: 'triage',
        facts: [],
        openQuestions: [],
        hypotheses: [],
        decisions: [],
        evidence: [],
        recentMessages: manyMessages,
        totalMessageCount: 12,
      },
      6,
    );

    expect(prompt).not.toContain('Message number 1"');
    expect(prompt).toContain('Message number 12');
    expect(prompt).toContain('<untrusted_data>');
  });

  it('asks contextual questions without repeating, resumes across worker restarts, and re-classifies on new evidence', async () => {
    const caseId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
    const store = createInMemoryAgentPersistence(caseId);
    const sharedCheckpointer = createMemoryCheckpointer();

    const makeRuntime = () => {
      const fake = new FakeLlmTransport();
      const llm = new ResilientLlmClient(
        {
          LLM_SMALL_MODEL: 'gpt-4o-mini',
          LLM_STRONG_MODEL: 'gpt-4o',
          LLM_TIMEOUT_MS: 5_000,
          LLM_MAX_RETRIES: 1,
        },
        fake,
      );
      return { llm, fake };
    };

    // Turn 1 (Worker instance #1): vague report asks <=2 questions and pauses in triage
    const worker1 = makeRuntime();
    const graph1 = buildCaseAgentGraph(
      { llm: worker1.llm, persistence: store.adapter },
      sharedCheckpointer,
    );
    const turn1 = await invokeCaseAgentThread(graph1, { caseId, trigger: 'created' });
    expect(turn1.intakeOutput?.isSufficient).toBe(false);
    expect(turn1.intakeOutput?.questions.length).toBeGreaterThan(0);
    expect(turn1.intakeOutput?.questions.length).toBeLessThanOrEqual(2);
    expect(store.getState()).toBe('triage');

    // Simulate worker restart (brand new graph instance sharing checkpointer)
    // User replies with concrete date & scope
    store.pushMessage('On 2026-12-10 the collection dashboard shows 45,000 INR instead of 42,000 INR.');
    const worker2 = makeRuntime();
    const graph2 = buildCaseAgentGraph(
      { llm: worker2.llm, persistence: store.adapter },
      sharedCheckpointer,
    );
    const turn2 = await invokeCaseAgentThread(graph2, { caseId, trigger: 'message' });
    expect(turn2.intakeOutput?.isSufficient).toBe(true);
    expect(store.getClassifications()).toHaveLength(1);
    expect(store.getClassifications()[0]?.category).toBe('bug');
    expect(store.getState()).toBe('investigating');

    // New evidence arrives showing intentional 7 PM compliance policy -> re-runs classification & keeps history
    const evId = '99999999-9999-4999-8999-000000000001';
    store.pushEvidence(
      evId,
      'RBI Compliance Rule',
      'Compliance policy blocks calls after 7 PM IST intentionally.',
    );
    const turn3 = await invokeCaseAgentThread(graph2, { caseId, trigger: 'evidence' });
    expect(turn3.classificationOutput?.label).toBe('config_or_operational');
    expect(turn3.classificationOutput?.evidenceIds).toContain(evId);
    expect(store.getClassifications()).toHaveLength(2);
    expect(store.getClassifications()[0]?.isCurrent).toBe(false);
    expect(store.getClassifications()[1]?.isCurrent).toBe(true);
    expect(store.getClassifications()[1]?.supersedesId).toBe(store.getClassifications()[0]?.id);
  });
});
