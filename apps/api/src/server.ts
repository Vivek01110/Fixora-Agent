import PgBoss from 'pg-boss';
import { applyEngineerProposalPatch } from '@resolveai/agent';
import {
  AgentArtifactsRepository,
  ApprovalsRepository,
  AuditEventsRepository,
  CaseFileRepository,
  CasesRepository,
  checkDatabaseHealth,
  closeCaseUpdatesListeners,
  ConflictsRepository,
  createDatabaseConnection,
  DuplicatesRepository,
  FollowUpsRepository,
  KnowledgeRepository,
  NotificationsRepository,
  PrdRepository,
  ProposalsRepository,
  runScheduledFollowUpSweep,
  subscribeCaseUpdates,
  TicketsRepository,
  ToolCallsRepository,
  UsersRepository,
  VerificationRepository,
  warmCaseUpdatesListener,
} from '@resolveai/db';
import {
  createLogger,
  fixRunnerEnvSchema,
  parseEnv,
  sandboxBudgetEnvSchema,
  WORKER_QUEUES,
} from '@resolveai/shared';
import { createApp } from './app.js';
import { loadApiEnv } from './config/env.js';
import type { CaseAgentArtifactsStore } from './modules/cases/cases.service.js';

async function startServer(): Promise<void> {
  const env = loadApiEnv();
  const logger = createLogger('api', env.LOG_LEVEL);
  const dbConnection = createDatabaseConnection(env.DATABASE_URL);

  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
    max: 3,
    ssl: env.DATABASE_URL.includes('supabase.') ? { rejectUnauthorized: false } : undefined,
  });
  boss.on('error', (error) => {
    logger.error({ err: error }, 'api_pg_boss_error');
  });
  await Promise.all([
    boss.start(),
    dbConnection.pool.query('SELECT 1'),
    warmCaseUpdatesListener(env.DATABASE_URL).catch((err: unknown) => {
      logger.warn({ err }, 'case_updates_listener_warmup_failed');
    }),
  ]);
  await boss.createQueue(WORKER_QUEUES.RUN_CASE_AGENT);

  const usersStore = new UsersRepository(dbConnection.db);
  const auditWriter = new AuditEventsRepository(dbConnection.db);
  const casesStore = new CasesRepository(dbConnection.db);
  const caseFileRepo = new CaseFileRepository(dbConnection.db);
  const artifactsRepo = new AgentArtifactsRepository(dbConnection.db);
  const toolCallsRepo = new ToolCallsRepository(dbConnection.db);
  const prdRepo = new PrdRepository(dbConnection.db);
  const conflictsRepo = new ConflictsRepository(dbConnection.db);
  const approvalsRepo = new ApprovalsRepository(dbConnection.db);
  const ticketsRepo = new TicketsRepository(dbConnection.db);
  const duplicatesRepo = new DuplicatesRepository(dbConnection.db);
  const followUpsRepo = new FollowUpsRepository(dbConnection.db);
  const notificationsRepo = new NotificationsRepository(dbConnection.db);
  const knowledgeRepo = new KnowledgeRepository(dbConnection.db);
  const verificationRepo = new VerificationRepository(dbConnection.db);
  const proposalsRepo = new ProposalsRepository(dbConnection.db);
  const fixEnv = parseEnv(fixRunnerEnvSchema);
  const sandboxEnv = parseEnv(sandboxBudgetEnvSchema);

  const caseArtifactsStore: CaseAgentArtifactsStore = {
    buildCaseFile: (caseId) => caseFileRepo.buildCaseFile(caseId),
    listAllMessages: (caseId) => caseFileRepo.listAllMessages(caseId),
    listClassifications: (caseId) => caseFileRepo.listClassifications(caseId),
    fetchCaseDetailBundle: (caseId) => caseFileRepo.fetchCaseDetailBundle(caseId),
    listToolCalls: (caseId) => toolCallsRepo.listByCaseId(caseId),
    listPrdVersions: (caseId) => prdRepo.listPrdVersions(caseId),
    listConflicts: (caseId) => conflictsRepo.listConflicts(caseId),
    countOpenConflicts: (caseId) => conflictsRepo.countOpenConflicts(caseId),
    resolveConflict: (input) => conflictsRepo.resolveConflict(input),
    listApprovals: (caseId) => approvalsRepo.listApprovals(caseId),
    decideApproval: (input) => approvalsRepo.decideApproval(input),
    listEngineeringTickets: (caseId) => ticketsRepo.listEngineeringTickets(caseId),
    listFollowUps: (caseId) => followUpsRepo.listForCase(caseId),
    listNotificationsForCase: (caseId) => notificationsRepo.listForCase(caseId),
    getDuplicateLink: (caseId) => duplicatesRepo.getDuplicateLink(caseId),
    listProposals: (caseId) => proposalsRepo.listProposals(caseId),
    applyProposalEdit: async (input) => {
      const result = await applyEngineerProposalPatch({
        caseId: input.caseId,
        caseTitle: input.caseTitle,
        faultSummary: input.faultSummary,
        targetFile: input.payload.targetFile,
        updatedContent: input.payload.updatedContent,
        note: input.payload.note,
        fixEnv: { ...fixEnv, SANDBOX_ROOT_PATH: sandboxEnv.SANDBOX_ROOT_PATH },
      });
      return proposalsRepo.saveProposal({
        caseId: input.caseId,
        faultFilePath: result.targetFile,
        faultSummary: input.faultSummary,
        proposedSolution: input.payload.note?.trim() || 'Engineer-adjusted solution patch.',
        proposedCode: input.payload.updatedContent,
        unifiedDiff: result.unifiedDiff,
        testOutput: result.testOutput,
        testsPassed: result.testsPassed,
        status: result.testsPassed ? (result.prUrl ? 'pr_opened' : 'verified') : 'edited',
        prNumber: result.prNumber,
        prUrl: result.prUrl,
        actorId: input.actorId,
        actorRole: input.actorRole,
        requestId: input.requestId,
      });
    },
    updateTicketStatus: (input) => ticketsRepo.updateTicketStatus(input),
    unlinkDuplicate: (input) => duplicatesRepo.unlinkDuplicate(input),
    confirmOrReopenCase: (input) => verificationRepo.confirmOrReopenCase(input),
    appendMessage: (input) => artifactsRepo.appendMessage(input),
    addEvidence: (input) => artifactsRepo.addEvidence(input),
    recordClassification: (input) => artifactsRepo.recordClassification(input),
  };

  const app = createApp({
    env,
    logger,
    checkDatabaseHealth: () => checkDatabaseHealth(dbConnection.pool),
    usersStore,
    auditWriter,
    casesStore,
    caseArtifactsStore,
    ownershipStore: {
      listNotificationsForUserOrRole: (userId, role) =>
        notificationsRepo.listForUserOrRole(userId, role),
      markNotificationRead: (id) => notificationsRepo.markRead(id),
      getDemoClockState: () => followUpsRepo.getClockState(),
      advanceDemoClockAndSweep: async (hours) => {
        const clock = await followUpsRepo.advanceClock(hours);
        const sweep = await runScheduledFollowUpSweep(dbConnection.db, new Date(clock.simulatedNow));
        return { clock, sweep };
      },
      searchKnowledge: (query, limit) => knowledgeRepo.searchHybrid(query, limit),
      resolveKnowledgeConflict: (input) => knowledgeRepo.resolveConflict(input),
    },
    enqueueCaseAgent: async (payload) => {
      await boss.send(WORKER_QUEUES.RUN_CASE_AGENT, payload);
    },
    subscribeCaseUpdates: (caseId, onUpdate) =>
      subscribeCaseUpdates(env.DATABASE_URL, caseId, onUpdate),
  });

  const server = app.listen(env.API_PORT, () => {
    logger.info({ port: env.API_PORT, node_env: env.NODE_ENV }, 'api_server_started');
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'api_server_stopping');
    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'api_server_close_error');
      }
      await boss.stop();
      await closeCaseUpdatesListeners();
      await dbConnection.close();
      logger.info('api_server_stopped');
      process.exit(closeErr ? 1 : 0);
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

startServer().catch((error: unknown) => {
  console.error('Failed to start API server:', error);
  process.exit(1);
});
