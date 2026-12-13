import {
  Annotation,
  END,
  MemorySaver,
  START,
  StateGraph,
  type BaseCheckpointSaver,
} from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import type {
  CaseFileSummary,
  ClassificationModelOutput,
  IntakeModelOutput,
  InvestigationConclusionModelOutput,
} from '@resolveai/shared';
import { runClassifyNode } from '../nodes/classify.node.js';
import { runFixNode, type FixNodeOutcome } from '../nodes/fix.node.js';
import { runIntakeNode } from '../nodes/intake.node.js';
import { runInvestigateNode } from '../nodes/investigate.node.js';
import type { CaseAgentRuntime } from '../nodes/runtime.js';

export type CaseAgentTrigger = 'created' | 'message' | 'evidence' | 'investigate' | 'fix' | 'resume';

export const CaseAgentAnnotation = Annotation.Root({
  caseId: Annotation<string>(),
  trigger: Annotation<CaseAgentTrigger>(),
  requestId: Annotation<string | null>({
    reducer: (_prev, next) => next ?? null,
    default: () => null,
  }),
  caseFile: Annotation<CaseFileSummary | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  askedQuestions: Annotation<string[]>({
    reducer: (prev, next) => Array.from(new Set([...prev, ...next])),
    default: () => [],
  }),
  intakeOutput: Annotation<IntakeModelOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  classificationOutput: Annotation<ClassificationModelOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  investigationOutput: Annotation<InvestigationConclusionModelOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  fixOutput: Annotation<FixNodeOutcome | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
});

export type CaseAgentGraphState = typeof CaseAgentAnnotation.State;

export async function createPostgresCheckpointer(databaseUrl: string): Promise<PostgresSaver> {
  const checkpointer = PostgresSaver.fromConnString(databaseUrl);
  await checkpointer.setup();
  return checkpointer;
}

export function createMemoryCheckpointer(): MemorySaver {
  return new MemorySaver();
}

/**
 * Compiles the ResolveAI LangGraph workflow with a Postgres (or Memory in tests)
 * checkpointer keyed by `thread_id = caseId`.
 */
export function buildCaseAgentGraph(
  runtime: CaseAgentRuntime,
  checkpointer: BaseCheckpointSaver,
) {
  const workflow = new StateGraph(CaseAgentAnnotation)
    .addNode('build_case_file', async (state) => {
      const caseFile = await runtime.persistence.buildCaseFile(state.caseId);
      return { caseFile };
    })
    .addNode('intake', async (state) => {
      const caseFile = state.caseFile ?? (await runtime.persistence.buildCaseFile(state.caseId));
      const { output, novelQuestions } = await runIntakeNode(runtime, {
        caseId: state.caseId,
        caseFile,
        priorQuestions: state.askedQuestions,
        requestId: state.requestId,
      });
      const refreshedCaseFile = await runtime.persistence.buildCaseFile(state.caseId);
      return {
        caseFile: refreshedCaseFile,
        intakeOutput: output,
        askedQuestions: novelQuestions,
      };
    })
    .addNode('classify', async (state) => {
      const refreshedCaseFile = await runtime.persistence.buildCaseFile(state.caseId);
      const classificationOutput = await runClassifyNode(runtime, {
        caseId: state.caseId,
        caseFile: refreshedCaseFile,
        requestId: state.requestId,
      });
      return {
        caseFile: refreshedCaseFile,
        classificationOutput,
      };
    })
    .addNode('investigate', async (state) => {
      const refreshedCaseFile = await runtime.persistence.buildCaseFile(state.caseId);
      const investigationOutput = await runInvestigateNode(runtime, {
        caseId: state.caseId,
        caseFile: refreshedCaseFile,
        requestId: state.requestId,
      });
      return {
        caseFile: await runtime.persistence.buildCaseFile(state.caseId),
        investigationOutput,
      };
    })
    .addNode('fix', async (state) => {
      const refreshedCaseFile = await runtime.persistence.buildCaseFile(state.caseId);
      const fixOutput = await runFixNode(runtime, {
        caseId: state.caseId,
        caseFile: refreshedCaseFile,
        investigation: state.investigationOutput,
        requestId: state.requestId,
      });
      return {
        caseFile: await runtime.persistence.buildCaseFile(state.caseId),
        fixOutput,
      };
    })
    .addEdge(START, 'build_case_file')
    .addConditionalEdges('build_case_file', (state) => {
      if (state.trigger === 'fix') return 'fix';
      if (state.trigger === 'investigate') return 'investigate';
      if (state.trigger === 'evidence') return 'classify';
      return 'intake';
    })
    .addConditionalEdges('intake', (state) =>
      state.intakeOutput?.isSufficient ? 'classify' : END,
    )
    .addConditionalEdges('classify', (state) => {
      if (!runtime.gateway) return END;
      const label = state.classificationOutput?.label;
      return label === 'bug' || label === 'config_or_operational' ? 'investigate' : END;
    })
    .addConditionalEdges('investigate', (state) =>
      runtime.fixRunner && state.investigationOutput?.nextAction === 'fix' ? 'fix' : END,
    )
    .addEdge('fix', END);

  return workflow.compile({ checkpointer });
}

export async function invokeCaseAgentThread(
  graph: ReturnType<typeof buildCaseAgentGraph>,
  input: {
    caseId: string;
    trigger: CaseAgentTrigger;
    requestId?: string | null;
  },
): Promise<CaseAgentGraphState> {
  return graph.invoke(
    {
      caseId: input.caseId,
      trigger: input.trigger,
      requestId: input.requestId ?? null,
    },
    {
      configurable: {
        thread_id: input.caseId,
      },
    },
  );
}
