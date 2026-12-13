import { API_V1_PREFIX, healthResponseSchema, type HealthResponse } from '@resolveai/shared';
import { fetchValidatedJson } from '@/lib/api-client';

export function fetchHealthStatus(): Promise<HealthResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/health`, healthResponseSchema);
}
