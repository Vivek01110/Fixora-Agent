import {
  invokeCaseAgentThread,
  type AgentPersistenceAdapter,
  type buildCaseAgentGraph,
  type CaseAgentGraphState,
} from '@resolveai/agent';
import {
  AgentArtifactsRepository,
  ApprovalsRepository,
  CaseFileRepository,
  CasesRepository,
  ConflictsRepository,
  DuplicatesRepository,
  FollowUpsRepository,
  InvestigationRepository,
  KnowledgeRepository,
  NotificationsRepository,
  notifyCaseUpdated,
  PrdRepository,
  ProposalsRepository,
  TicketsRepository,
  type DatabaseClient,
} from '@resolveai/db';
import {
  runCaseAgentPayloadSchema,
  WORKER_QUEUES,
  type StructuredLogger,
} from '@resolveai/shared';
import type { BossJob } from './ping-worker.job.js';

export interface AgentBossLike {
  createQueue: (name: string) => Promise<void>;
  work: (name: string, handler: (jobs: BossJob<unknown>[]) => Promise<void>) => Promise<string>;
}

/**
 * Builds the Postgres-backed persistence adapter used by LangGraph nodes inside the worker.
 */
export function createDbAgentPersistence(db: DatabaseClient): AgentPersistenceAdapter {
  const caseFileRepo = new CaseFileRepository(db);
  const artifactsRepo = new AgentArtifactsRepository(db);
  const casesRepo = new CasesRepository(db);
  const investigationRepo = new InvestigationRepository(db);
  const prdRepo = new PrdRepository(db);
  const conflictsRepo = new ConflictsRepository(db);
  const approvalsRepo = new ApprovalsRepository(db);
  const ticketsRepo = new TicketsRepository(db);
  const duplicatesRepo = new DuplicatesRepository(db);
  const knowledgeRepo = new KnowledgeRepository(db);
  const followUpsRepo = new FollowUpsRepository(db);
  const notificationsRepo = new NotificationsRepository(db);
  const proposalsRepo = new ProposalsRepository(db);

  return {
    buildCaseFile: (caseId, recentLimit) => caseFileRepo.buildCaseFile(caseId, recentLimit),
    recordIntakeTurn: (input) => artifactsRepo.recordIntakeTurn(input),
    recordClassification: (input) =>
      artifactsRepo.recordClassification({
        ...input,
        actorId: null,
      }),
    addEvidence: (input) =>
      artifactsRepo.addEvidence({
        ...input,
        actorId: null,
      }),
    recordHypotheses: (caseId, items) => investigationRepo.recordHypotheses(caseId, items),
    recordConclusion: (input) => investigationRepo.recordConclusion(input),
    recordTicket: (input) => investigationRepo.recordTicket(input),
    recordEscalationReport: (report, requestId) =>
      investigationRepo.recordEscalationReport(report, requestId),
    savePrdVersion: (input) => prdRepo.savePrdVersion(input),
    recordConflicts: (caseId, items, requestId) =>
      conflictsRepo.recordConflicts(caseId, items, requestId),
    countOpenConflicts: (caseId) => conflictsRepo.countOpenConflicts(caseId),
    createPendingApproval: (input) => approvalsRepo.createPendingApproval(input),
    createApprovedEngineeringTickets: (input) => ticketsRepo.createApprovedEngineeringTickets(input),
    searchKnowledge: (query, limit) => knowledgeRepo.searchHybrid(query, limit),
    findDuplicateCandidates: (caseId, queryText) => duplicatesRepo.findCandidates(caseId, queryText),
    linkDuplicate: (input) => duplicatesRepo.linkDuplicate(input),
    listTicketsForCase: (caseId) => ticketsRepo.listEngineeringTickets(caseId),
    listPrdVersionsForCase: (caseId) => prdRepo.listPrdVersions(caseId),
    createFollowUp: async (input) => {
      const clock = await followUpsRepo.getClockState();
      await followUpsRepo.createIdempotent({
        ...input,
        dueAt: new Date(new Date(clock.simulatedNow).getTime() + 24 * 3600_000),
      });
    },
    sendNotification: async (input) => {
      await notificationsRepo.createIfAbsent(input);
    },
    saveProposal: (input) => proposalsRepo.saveProposal(input),
    appendAgentMessage: (input) =>
      artifactsRepo.appendMessage({
        caseId: input.caseId,
        senderId: null,
        senderRole: 'agent',
        content: input.content,
        requestId: input.requestId,
      }),
    transitionCaseState: async (input) => {
      const existing = await casesRepo.findById(input.caseId);
      if (!existing) {
        return;
      }
      await casesRepo.transitionWithAudit({
        caseId: input.caseId,
        toState: input.toState,
        actorId: existing.requesterId,
        actorRole: 'admin',
        reason: input.reason,
        requestId: input.requestId,
      });
      await notifyCaseUpdated(db, input.caseId);
    },
  };
}

export async function handleRunCaseAgentJob(
  job: BossJob<unknown>,
  graph: ReturnType<typeof buildCaseAgentGraph>,
  logger: StructuredLogger,
): Promise<CaseAgentGraphState> {
  const payload = runCaseAgentPayloadSchema.parse(job.data);
  const log = logger.child({ case_id: payload.caseId, job_id: job.id });

  log.info({ trigger: payload.trigger }, 'run_case_agent_started');
  const finalState = await invokeCaseAgentThread(graph, {
    caseId: payload.caseId,
    trigger: payload.trigger,
    approvalResume: payload.approvalResume,
    requestId: payload.requestId ?? null,
  });
  log.info(
    {
      classification: finalState.classificationOutput?.label ?? null,
      next_action: finalState.investigationOutput?.nextAction ?? null,
      prd_version: finalState.pmOutput?.prdVersion.version ?? null,
      sufficient: finalState.intakeOutput?.isSufficient ?? null,
    },
    'run_case_agent_completed',
  );

  return finalState;
}

export async function registerRunCaseAgentJob(
  boss: AgentBossLike,
  graph: ReturnType<typeof buildCaseAgentGraph>,
  logger: StructuredLogger,
): Promise<void> {
  await boss.createQueue(WORKER_QUEUES.RUN_CASE_AGENT);

  await boss.work(WORKER_QUEUES.RUN_CASE_AGENT, async (jobs) => {
    for (const job of jobs) {
      await handleRunCaseAgentJob(job, graph, logger);
    }
  });
}
