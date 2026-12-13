import PgBoss from 'pg-boss';
import {
  buildCaseAgentGraph,
  createLlmClientFromEnv,
  createPostgresCheckpointer,
} from '@resolveai/agent';
import { createDatabaseConnection } from '@resolveai/db';
import { WORKER_QUEUES, createLogger, parseEnv, workerEnvSchema } from '@resolveai/shared';
import { registerPingWorkerJob } from './jobs/ping-worker.job.js';
import { createDbAgentPersistence, registerRunCaseAgentJob } from './jobs/run-case-agent.job.js';

async function startWorker(): Promise<void> {
  const env = parseEnv(workerEnvSchema);
  const logger = createLogger('worker', env.LOG_LEVEL);
  const dbConnection = createDatabaseConnection(env.DATABASE_URL);

  const checkpointer = await createPostgresCheckpointer(env.DATABASE_URL);
  const llm = createLlmClientFromEnv(env, logger);
  const persistence = createDbAgentPersistence(dbConnection.db);
  const graph = buildCaseAgentGraph({ llm, persistence }, checkpointer);

  const boss = new PgBoss(env.DATABASE_URL);
  boss.on('error', (error) => {
    logger.error({ err: error }, 'pg_boss_error');
  });

  await boss.start();
  logger.info({ node_env: env.NODE_ENV, llm_provider: env.LLM_PROVIDER }, 'worker_started');

  await registerPingWorkerJob(boss, logger, {
    enqueueStartupPing: env.WORKER_RUN_STARTUP_PING,
  });
  await registerRunCaseAgentJob(boss, graph, logger);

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
