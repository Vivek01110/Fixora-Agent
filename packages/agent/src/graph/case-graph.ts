import {
  Command,
  END,
  interrupt,
  MemorySaver,
  START,
  StateGraph,
  type BaseCheckpointSaver,
} from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import pg from 'pg';
import { runClassifyNode } from '../nodes/classify.node.js';
import { runFixNode } from '../nodes/fix.node.js';
import { runIntakeNode } from '../nodes/intake.node.js';
import { runInvestigateNode } from '../nodes/investigate.node.js';
import { runPmSpecifyNode } from '../nodes/pm-specify.node.js';
import { runPmTicketsNode } from '../nodes/pm-tickets.node.js';
import { runVerifyNode } from '../nodes/verify.node.js';
import type { CaseAgentRuntime } from '../nodes/runtime.js';
import {
  CaseAgentAnnotation,
  type ApprovalResumePayload,
  type CaseAgentGraphState,
  type CaseAgentTrigger,
} from './case-graph-state.js';

export * from './case-graph-state.js';

export async function createPostgresCheckpointer(databaseUrl: string): Promise<PostgresSaver> {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 25_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: databaseUrl.includes('supabase.') ? { rejectUnauthorized: false } : undefined,
  });
  const checkpointer = new PostgresSaver(pool);
  await checkpointer.setup();
  return checkpointer;
}

export function createMemoryCheckpointer(): MemorySaver {
  return new MemorySaver();
}

export function buildCaseAgentGraph(runtime: CaseAgentRuntime, checkpointer: BaseCheckpointSaver) {
  const workflow = new StateGraph(CaseAgentAnnotation)
    .addNode('build_case_file', async (state) => ({
      caseFile: await runtime.persistence.buildCaseFile(state.caseId),
    }))
    .addNode('intake', async (state) => {
      const caseFile = state.caseFile ?? (await runtime.persistence.buildCaseFile(state.caseId));
      const { output, novelQuestions } = await runIntakeNode(runtime, {
        caseId: state.caseId,
        caseFile,
        priorQuestions: state.askedQuestions,
        requestId: state.requestId,
      });
      return {
        caseFile: output.isSufficient ? await runtime.persistence.buildCaseFile(state.caseId) : caseFile,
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
      return { caseFile: refreshedCaseFile, classificationOutput };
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
    .addNode('specify', async (state) => {
      const refreshedCaseFile = await runtime.persistence.buildCaseFile(state.caseId);
      const pmOutput = await runPmSpecifyNode(runtime, {
        caseId: state.caseId,
        caseFile: refreshedCaseFile,
        requestId: state.requestId,
      });
      return {
        caseFile: await runtime.persistence.buildCaseFile(state.caseId),
        pmOutput,
      };
    })
    .addNode('await_prd_approval', async (state) => {
      const resumed = interrupt({
        type: 'prd_approval_required',
        caseId: state.caseId,
        prdVersionId: state.pmOutput?.prdVersion.id ?? null,
        approvalId: state.pmOutput?.approvalId ?? null,
      }) as ApprovalResumePayload;

      if (resumed.action === 'request_changes') {
        await runtime.persistence.appendAgentMessage?.({
          caseId: state.caseId,
          content: `Changes requested on PRD: ${resumed.comment}. Revising PRD with diff.`,
          requestId: state.requestId,
        });
        await runtime.persistence.transitionCaseState({
          caseId: state.caseId,
          toState: 'specifying',
          reason: `PRD changes requested: ${resumed.comment}`,
          requestId: state.requestId,
        });
      } else if (resumed.action === 'reject') {
        await runtime.persistence.appendAgentMessage?.({
          caseId: state.caseId,
          content: `PRD rejected: ${resumed.comment}. No engineering tickets created.`,
          requestId: state.requestId,
        });
        await runtime.persistence.transitionCaseState({
          caseId: state.caseId,
          toState: 'closed',
          reason: `PRD rejected: ${resumed.comment}`,
          requestId: state.requestId,
        });
      }

      return { approvalDecision: resumed };
    })
    .addNode('create_tickets', async (state) => {
      const refreshedCaseFile = await runtime.persistence.buildCaseFile(state.caseId);
      const approvalId =
        state.approvalDecision?.approvalId ?? state.pmOutput?.approvalId ?? '';
      const ticketsOutput = await runPmTicketsNode(runtime, {
        caseId: state.caseId,
        caseFile: refreshedCaseFile,
        approvalId,
        prdTitle: state.pmOutput?.prdVersion.title ?? refreshedCaseFile.title,
        requestId: state.requestId,
      });
      return {
        caseFile: await runtime.persistence.buildCaseFile(state.caseId),
        ticketsOutput,
      };
    })
    .addNode('verify', async (state) => {
      const refreshedCaseFile = await runtime.persistence.buildCaseFile(state.caseId);
      const verificationOutput = await runVerifyNode(runtime, {
        caseId: state.caseId,
        caseFile: refreshedCaseFile,
        requestId: state.requestId,
      });
      return {
        caseFile: await runtime.persistence.buildCaseFile(state.caseId),
        verificationOutput,
      };
    })
    .addEdge(START, 'build_case_file')
    .addConditionalEdges('build_case_file', (state) => {
      if (state.trigger === 'verify') return 'verify';
      if (state.trigger === 'specify') return 'specify';
      if (state.trigger === 'fix') return 'fix';
      if (state.trigger === 'investigate') return 'investigate';
      if (state.trigger === 'evidence') return 'classify';
      return 'intake';
    })
    .addConditionalEdges('intake', (state) =>
      state.intakeOutput?.isSufficient ? 'classify' : END,
    )
    .addConditionalEdges('classify', (state) => {
      const label = state.classificationOutput?.label;
      if ((label === 'new_feature' || label === 'enhancement') && runtime.persistence.savePrdVersion) {
        return 'specify';
      }
      if (runtime.gateway && (label === 'bug' || label === 'config_or_operational')) {
        return 'investigate';
      }
      return END;
    })
    .addConditionalEdges('investigate', (state) =>
      runtime.fixRunner && state.investigationOutput?.nextAction === 'fix' ? 'fix' : END,
    )
    .addConditionalEdges('specify', (state) =>
      state.pmOutput && !state.pmOutput.hasOpenConflicts && state.pmOutput.approvalId
        ? 'await_prd_approval'
        : END,
    )
    .addConditionalEdges('await_prd_approval', (state) => {
      const action = state.approvalDecision?.action;
      if (action === 'approve') return 'create_tickets';
      if (action === 'request_changes') return 'specify';
      return END;
    })
    .addEdge('create_tickets', END)
    .addEdge('verify', END)
    .addEdge('fix', END);

  return workflow.compile({ checkpointer });
}

export async function invokeCaseAgentThread(
  graph: ReturnType<typeof buildCaseAgentGraph>,
  input: {
    caseId: string;
    trigger: CaseAgentTrigger;
    approvalResume?: ApprovalResumePayload;
    requestId?: string | null;
  },
): Promise<CaseAgentGraphState> {
  if (input.approvalResume) {
    return graph.invoke(new Command({ resume: input.approvalResume }), {
      configurable: { thread_id: input.caseId },
    });
  }

  return graph.invoke(
    {
      caseId: input.caseId,
      trigger: input.trigger,
      requestId: input.requestId ?? null,
    },
    { configurable: { thread_id: input.caseId } },
  );
}
