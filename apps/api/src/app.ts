import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, Router } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { API_V1_PREFIX, createLogger, type ApiEnv, type StructuredLogger } from '@resolveai/shared';
import { createAuthenticateMiddleware } from './middleware/auth.js';
import { createErrorHandlerMiddleware } from './middleware/error-handler.js';
import { notFoundMiddleware } from './middleware/not-found.js';
import { createRequestIdMiddleware } from './middleware/request-id.js';
import { requestLoggerMiddleware } from './middleware/request-logger.js';
import { createAuthController } from './modules/auth/auth.controller.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService, type AuthAuditWriter, type AuthUsersStore } from './modules/auth/auth.service.js';
import { createCasesOwnershipController } from './modules/cases/cases-ownership.controller.js';
import { CasesOwnershipService } from './modules/cases/cases-ownership.service.js';
import { createCasesPmController } from './modules/cases/cases-pm.controller.js';
import { CasesPmService } from './modules/cases/cases-pm.service.js';
import { createCasesController, type SubscribeCaseUpdatesFn } from './modules/cases/cases.controller.js';
import { createCasesRouter } from './modules/cases/cases.routes.js';
import {
  CasesService,
  type CaseAgentArtifactsStore,
  type CasesStore,
  type EnqueueCaseAgentFn,
} from './modules/cases/cases.service.js';
import { createHealthController } from './modules/health/health.controller.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { HealthService, type CheckDatabaseHealthFn } from './modules/health/health.service.js';
import { createOwnershipRouter, type OwnershipStore } from './modules/ownership/ownership.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';

export interface CreateAppOptions {
  env: ApiEnv;
  checkDatabaseHealth: CheckDatabaseHealthFn;
  logger?: StructuredLogger;
  usersStore?: AuthUsersStore;
  auditWriter?: AuthAuditWriter;
  casesStore?: CasesStore;
  caseArtifactsStore?: CaseAgentArtifactsStore;
  ownershipStore?: OwnershipStore;
  enqueueCaseAgent?: EnqueueCaseAgentFn;
  subscribeCaseUpdates?: SubscribeCaseUpdatesFn;
  extraApiRoutes?: Router;
}

/**
 * Builds the configured Express application with security middleware, request IDs,
 * structured logging, rate limiting, cookie auth, RBAC routes, and centralized error handling.
 */
export function createApp(options: CreateAppOptions): Express {
  const {
    env,
    checkDatabaseHealth,
    usersStore,
    auditWriter,
    casesStore,
    caseArtifactsStore,
    ownershipStore,
    enqueueCaseAgent,
    subscribeCaseUpdates,
    extraApiRoutes,
  } = options;
  const logger = options.logger ?? createLogger('api', env.LOG_LEVEL);

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.use(createRequestIdMiddleware(logger));
  app.use(requestLoggerMiddleware);

  app.use(
    API_V1_PREFIX,
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      limit: env.RATE_LIMIT_MAX,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
    }),
  );

  const authenticate = createAuthenticateMiddleware(env);
  const healthService = new HealthService(checkDatabaseHealth);
  const healthController = createHealthController(healthService);

  const v1Router = Router();
  v1Router.use(createHealthRouter(healthController));

  if (usersStore && auditWriter) {
    const authService = new AuthService(env, usersStore, auditWriter);
    const authController = createAuthController(env, authService);
    v1Router.use(createAuthRouter(authController, authenticate));
    v1Router.use(createUsersRouter(authService, authenticate));
  }

  if (casesStore) {
    const casesService = new CasesService(casesStore, caseArtifactsStore, enqueueCaseAgent);
    const casesController = createCasesController(casesService, subscribeCaseUpdates);
    const pmService = new CasesPmService(casesService, caseArtifactsStore, enqueueCaseAgent);
    const pmController = createCasesPmController(pmService);
    const ownershipService = new CasesOwnershipService(
      casesService,
      caseArtifactsStore,
      enqueueCaseAgent,
    );
    const ownershipController = createCasesOwnershipController(ownershipService);
    v1Router.use(createCasesRouter(casesController, authenticate, pmController, ownershipController));
  }

  if (ownershipStore) {
    v1Router.use(createOwnershipRouter(ownershipStore, authenticate));
  }

  if (extraApiRoutes) {
    v1Router.use(extraApiRoutes);
  }
  app.use(API_V1_PREFIX, v1Router);

  app.use(notFoundMiddleware);
  app.use(createErrorHandlerMiddleware(logger));

  return app;
}
