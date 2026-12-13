import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { HTTP_STATUS, UnauthorizedError, type ApiEnv } from '@resolveai/shared';
import { authSessionResponseSchema, loginRequestSchema, registerRequestSchema } from './auth.schema.js';
import type { AuthService } from './auth.service.js';

export interface AuthController {
  login: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  register: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  logout: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  me: (req: Request, res: Response, next: NextFunction) => Promise<void>;
}

function buildCookieOptions(env: ApiEnv): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export function createAuthController(env: ApiEnv, authService: AuthService): AuthController {
  return {
    login: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = loginRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const { user, token } = await authService.login(input, requestId);

        res.cookie(env.AUTH_COOKIE_NAME, token, buildCookieOptions(env));
        res.status(HTTP_STATUS.OK).json(authSessionResponseSchema.parse({ user }));
      } catch (error) {
        next(error);
      }
    },

    register: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = registerRequestSchema.parse(req.body);
        const requestId = req.context?.requestId ?? 'unknown';
        const { user, token } = await authService.register(input, requestId);

        res.cookie(env.AUTH_COOKIE_NAME, token, buildCookieOptions(env));
        res.status(HTTP_STATUS.CREATED).json(authSessionResponseSchema.parse({ user }));
      } catch (error) {
        next(error);
      }
    },

    logout: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        res.clearCookie(env.AUTH_COOKIE_NAME, {
          httpOnly: true,
          sameSite: 'lax',
          secure: env.NODE_ENV === 'production',
          path: '/',
        });
        res.status(HTTP_STATUS.OK).json({ ok: true });
      } catch (error) {
        next(error);
      }
    },

    me: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) {
          throw new UnauthorizedError();
        }
        const user = await authService.getCurrentUser(req.auth.userId);
        res.status(HTTP_STATUS.OK).json(authSessionResponseSchema.parse({ user }));
      } catch (error) {
        next(error);
      }
    },
  };
}
