import {
  API_V1_PREFIX,
  authSessionResponseSchema,
  type AuthSessionResponse,
  type LoginRequest,
} from '@resolveai/shared';
import { z } from 'zod';
import { fetchValidatedJson } from '@/lib/api-client';

const logoutResponseSchema = z.object({ ok: z.boolean() });

export function loginWithPassword(input: LoginRequest): Promise<AuthSessionResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/auth/login`, authSessionResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function logoutSession(): Promise<{ ok: boolean }> {
  return fetchValidatedJson(`${API_V1_PREFIX}/auth/logout`, logoutResponseSchema, {
    method: 'POST',
  });
}

export function fetchCurrentSession(): Promise<AuthSessionResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/auth/me`, authSessionResponseSchema);
}
