import {
  AuditEventsRepository,
  CasesRepository,
  checkDatabaseHealth,
  createDatabaseConnection,
  UsersRepository,
} from '@resolveai/db';
import { createLogger } from '@resolveai/shared';
import { createApp } from './app.js';
import { loadApiEnv } from './config/env.js';

async function startServer(): Promise<void> {
  const env = loadApiEnv();
  const logger = createLogger('api', env.LOG_LEVEL);
  const dbConnection = createDatabaseConnection(env.DATABASE_URL);

  const usersStore = new UsersRepository(dbConnection.db);
  const auditWriter = new AuditEventsRepository(dbConnection.db);
  const casesStore = new CasesRepository(dbConnection.db);

  const app = createApp({
    env,
    logger,
    checkDatabaseHealth: () => checkDatabaseHealth(dbConnection.pool),
    usersStore,
    auditWriter,
    casesStore,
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
