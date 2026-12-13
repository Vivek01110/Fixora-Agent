import PgBoss from 'pg-boss';
import {
  AgentArtifactsRepository,
  AuditEventsRepository,
  CaseFileRepository,
  CasesRepository,
  checkDatabaseHealth,
  createDatabaseConnection,
  subscribeCaseUpdates,
  ToolCallsRepository,
  UsersRepository,
} from '@resolveai/db';
import { createLogger, WORKER_QUEUES } from '@resolveai/shared';
import { createApp } from './app.js';
import { loadApiEnv } from './config/env.js';
import type { CaseAgentArtifactsStore } from './modules/cases/cases.service.js';

async function startServer(): Promise<void> {
  const env = loadApiEnv();
  const logger = createLogger('api', env.LOG_LEVEL);
  const dbConnection = createDatabaseConnection(env.DATABASE_URL);

  const boss = new PgBoss(env.DATABASE_URL);
  boss.on('error', (error) => {
    logger.error({ err: error }, 'api_pg_boss_error');
  });
  await boss.start();
  await boss.createQueue(WORKER_QUEUES.RUN_CASE_AGENT);

  const usersStore = new UsersRepository(dbConnection.db);
  const auditWriter = new AuditEventsRepository(dbConnection.db);
  const casesStore = new CasesRepository(dbConnection.db);
  const caseFileRepo = new CaseFileRepository(dbConnection.db);
  const artifactsRepo = new AgentArtifactsRepository(dbConnection.db);
  const toolCallsRepo = new ToolCallsRepository(dbConnection.db);

  const caseArtifactsStore: CaseAgentArtifactsStore = {
    buildCaseFile: (caseId) => caseFileRepo.buildCaseFile(caseId),
    listAllMessages: (caseId) => caseFileRepo.listAllMessages(caseId),
    listClassifications: (caseId) => caseFileRepo.listClassifications(caseId),
    listToolCalls: (caseId) => toolCallsRepo.listByCaseId(caseId),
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
