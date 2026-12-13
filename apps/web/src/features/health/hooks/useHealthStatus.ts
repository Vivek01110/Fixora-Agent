import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { HealthResponse } from '@resolveai/shared';
import { fetchHealthStatus } from '../api/health-api';

export const HEALTH_QUERY_KEY = ['system', 'health'] as const;

export function useHealthStatus(): UseQueryResult<HealthResponse, Error> {
  return useQuery({
    queryKey: HEALTH_QUERY_KEY,
    queryFn: fetchHealthStatus,
    refetchInterval: 30_000,
    retry: 1,
  });
}
