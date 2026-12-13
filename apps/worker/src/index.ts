import PgBoss from 'pg-boss';
import {
  buildCaseAgentGraph,
  createDefaultToolRegistry,
  createLlmClientFromEnv,
  createOctokitPrService,
  createPostgresCheckpointer,
  createSandboxTestRunner,
  ToolGateway,
} from '@resolveai/agent';
import { createDatabaseConnection, ToolCallsRepository } from '@resolveai/db';
import { WORKER_QUEUES, createLogger, parseEnv, workerEnvSchema } from '@resolveai/shared';
import { registerFollowUpSweepJob } from './jobs/follow-up-sweep.job.js';
import { registerPingWorkerJob } from './jobs/ping-worker.job.js';
import { createDbAgentPersistence, registerRunCaseAgentJob } from './jobs/run-case-agent.job.js';

async function startWorker(): Promise<void> {
  const env = parseEnv(workerEnvSchema);
  const logger = createLogger('worker', env.LOG_LEVEL);
  const dbConnection = createDatabaseConnection(env.DATABASE_URL);
  await dbConnection.pool.query('SELECT 1');

  const checkpointer = await createPostgresCheckpointer(env.DATABASE_URL);
  const llm = createLlmClientFromEnv(env, logger);
  const persistence = createDbAgentPersistence(dbConnection.db);
  const toolCallsRepo = new ToolCallsRepository(dbConnection.db);

  const registry = createDefaultToolRegistry({
    sandboxRootPath: env.SANDBOX_ROOT_PATH,
    sandboxApiUrl: env.SANDBOX_API_URL,
    sandboxReadOnlyDbUrl: env.SANDBOX_READONLY_DATABASE_URL,
  });

  const gateway = new ToolGateway({
    registry,
    toolCallLogger: toolCallsRepo,
    maxCallsPerCase: env.AGENT_MAX_TOOL_CALLS_PER_CASE,
    maxTokensPerCase: env.AGENT_MAX_TOKENS_PER_CASE,
    getTokensUsedForCase: (caseId) =>
      llm
        .getRecordedUsage()
        .filter((u) => u.caseId === caseId)
        .reduce((sum, u) => sum + u.totalTokens, 0),
    logger,
  });

  const githubPr =
    env.GITHUB_TOKEN && env.GITHUB_SANDBOX_OWNER ? createOctokitPrService(env) : undefined;

  const graph = buildCaseAgentGraph(
    {
      llm,
      persistence,
      gateway,
      registry,
      fixRunner: {
        sandboxRootPath: env.SANDBOX_ROOT_PATH,
        maxAttempts: env.FIX_MAX_ATTEMPTS,
        runTests: createSandboxTestRunner(env),
        githubPr,
      },
    },
    checkpointer,
  );

  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
    max: 3,
    pollingIntervalSeconds: 0.4,
    ssl: env.DATABASE_URL.includes('supabase.') ? { rejectUnauthorized: false } : undefined,
  });
  boss.on('error', (error) => {
    logger.error({ err: error }, 'pg_boss_error');
  });

  await boss.start();
  logger.info({ node_env: env.NODE_ENV, llm_provider: env.LLM_PROVIDER }, 'worker_started');

  await registerPingWorkerJob(boss, logger, {
    enqueueStartupPing: env.WORKER_RUN_STARTUP_PING,
  });
  await registerRunCaseAgentJob(boss, graph, logger);
  await registerFollowUpSweepJob(boss, dbConnection.db, logger);

  const intervalHandle = setInterval(() => {
    void boss
      .send(WORKER_QUEUES.PING_WORKER, {
        triggeredBy: 'worker-interval',
        requestedAt: new Date().toISOString(),
      })
      .catch((error: unknown) => {
        logger.error({ err: error }, 'ping_worker_schedule_error');
      });
  }, env.WORKER_HEALTH_JOB_INTERVAL_MS);

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'worker_stopping');
    clearInterval(intervalHandle);
    await boss.stop();
    await dbConnection.close();
    logger.info('worker_stopped');
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

startWorker().catch((error: unknown) => {
  console.error('Failed to start worker:', error);
  process.exit(1);
});
