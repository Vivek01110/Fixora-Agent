import { z } from 'zod';
import { USER_ROLES } from '../constants/rbac.js';

export const userRoleSchema = z.enum(USER_ROLES);

export const loginRequestSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const registerRequestSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const adminCreateUserRequestSchema = registerRequestSchema.extend({
  role: userRoleSchema,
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

export const usersListResponseSchema = z.object({
  users: z.array(userPublicSchema),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type AdminCreateUserRequest = z.infer<typeof adminCreateUserRequestSchema>;
export type AuthTokenPayload = z.infer<typeof authTokenPayloadSchema>;
export type UserPublic = z.infer<typeof userPublicSchema>;
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;
export type UsersListResponse = z.infer<typeof usersListResponseSchema>;
