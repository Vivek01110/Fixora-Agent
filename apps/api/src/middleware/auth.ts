import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import {
  authTokenPayloadSchema,
  ForbiddenError,
  hasPermission,
  hasRole,
  UnauthorizedError,
  type ApiEnv,
  type Permission,
  type UserRole,
} from '@resolveai/shared';

export interface AuthenticatedActor {
  userId: string;
  email: string;
  role: UserRole;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedActor;
    }
  }
}

function readAuthToken(req: Request, cookieName: string): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[cookieName];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

/**
 * Verifies the JWT stored in the httpOnly auth cookie and attaches `req.auth`.
 */
export function createAuthenticateMiddleware(env: ApiEnv): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const token = readAuthToken(req, env.AUTH_COOKIE_NAME);
    if (!token) {
      next(new UnauthorizedError('Missing authentication cookie'));
      return;
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET);
      const parsed = authTokenPayloadSchema.parse(decoded);
      req.auth = {
        userId: parsed.sub,
        email: parsed.email,
        role: parsed.role,
        name: parsed.name,
      };
      next();
    } catch {
      next(new UnauthorizedError('Invalid or expired authentication session'));
    }
  };
}

/**
 * Enforces that the authenticated user holds one of the allowed roles.
 */
export function requireRole(...allowedRoles: readonly UserRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError());
      return;
    }

    if (!hasRole(req.auth.role, allowedRoles)) {
      next(new ForbiddenError(`Role "${req.auth.role}" is not permitted for this action`));
      return;
    }

    next();
  };
}

/**
 * Enforces that the authenticated user's role grants the requested permission.
 */
export function requirePermission(permission: Permission): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError());
      return;
    }

    if (!hasPermission(req.auth.role, permission)) {
      next(new ForbiddenError(`Missing required permission "${permission}"`));
      return;
    }

    next();
  };
}
