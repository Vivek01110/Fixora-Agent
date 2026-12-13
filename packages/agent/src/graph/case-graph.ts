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
} from '@resolveai/shared';
import { runClassifyNode } from '../nodes/classify.node.js';
import { runIntakeNode } from '../nodes/intake.node.js';
import type { CaseAgentRuntime } from '../nodes/runtime.js';

export type CaseAgentTrigger = 'created' | 'message' | 'evidence' | 'resume';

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
    .addEdge(START, 'build_case_file')
    .addConditionalEdges('build_case_file', (state) =>
      state.trigger === 'evidence' ? 'classify' : 'intake',
    )
    .addConditionalEdges('intake', (state) =>
      state.intakeOutput?.isSufficient ? 'classify' : END,
    )
    .addEdge('classify', END);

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
