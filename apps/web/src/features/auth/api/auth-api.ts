import {
  API_V1_PREFIX,
  authSessionResponseSchema,
  inAppNotificationRecordSchema,
  userPublicSchema,
  usersListResponseSchema,
  type AdminCreateUserRequest,
  type AuthSessionResponse,
  type InAppNotificationRecord,
  type LoginRequest,
  type RegisterRequest,
  type UserPublic,
  type UsersListResponse,
} from '@resolveai/shared';
import { z } from 'zod';
import { fetchValidatedJson } from '@/lib/api-client';

const okResponseSchema = z.object({ ok: z.boolean() });

export function loginWithPassword(input: LoginRequest): Promise<AuthSessionResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/auth/login`, authSessionResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function registerAccount(input: RegisterRequest): Promise<AuthSessionResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/auth/register`, authSessionResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function logoutSession(): Promise<{ ok: boolean }> {
  return fetchValidatedJson(`${API_V1_PREFIX}/auth/logout`, okResponseSchema, {
    method: 'POST',
  });
}

export function fetchCurrentSession(): Promise<AuthSessionResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/auth/me`, authSessionResponseSchema);
}

export function fetchTeamUsers(): Promise<UsersListResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/users`, usersListResponseSchema);
}

export async function createTeamUser(input: AdminCreateUserRequest): Promise<UserPublic> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/users`,
    z.object({ user: userPublicSchema }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return res.user;
}

export async function fetchMyNotifications(): Promise<InAppNotificationRecord[]> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/notifications`,
    z.object({ notifications: z.array(inAppNotificationRecordSchema) }),
  );
  return res.notifications;
}

export function markNotificationReadApi(id: string): Promise<{ ok: boolean }> {
  return fetchValidatedJson(`${API_V1_PREFIX}/notifications/${id}/read`, okResponseSchema, {
    method: 'POST',
  });
}
