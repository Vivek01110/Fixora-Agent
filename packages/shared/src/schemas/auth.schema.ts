import { z } from 'zod';
import { USER_ROLES } from '../constants/rbac.js';

export const userRoleSchema = z.enum(USER_ROLES);

export const loginRequestSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const authTokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  role: userRoleSchema,
  name: z.string().min(1),
});

export const userPublicSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1),
  role: userRoleSchema,
  isActive: z.boolean(),
  createdAt: z.string().datetime(),
});

export const authSessionResponseSchema = z.object({
  user: userPublicSchema,
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type AuthTokenPayload = z.infer<typeof authTokenPayloadSchema>;
export type UserPublic = z.infer<typeof userPublicSchema>;
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;
