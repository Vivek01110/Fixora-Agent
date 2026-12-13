import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AuthSessionResponse, LoginRequest } from '@resolveai/shared';
import { ApiClientError } from '@/lib/api-client';
import { fetchCurrentSession, loginWithPassword, logoutSession } from '../api/auth-api';

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export function useCurrentUser(): UseQueryResult<AuthSessionResponse['user'] | null, Error> {
  return useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async () => {
      try {
        const res = await fetchCurrentSession();
        return res.user;
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 401) {
          return null;
        }
        throw error;
      }
    },
    retry: false,
  });
}

export function useLogin(): UseMutationResult<AuthSessionResponse, Error, LoginRequest> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: loginWithPassword,
    onSuccess: (data) => {
      queryClient.setQueryData(AUTH_QUERY_KEY, data.user);
    },
  });
}

export function useLogout(): UseMutationResult<{ ok: boolean }, Error, void> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: logoutSession,
    onSuccess: () => {
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
    },
  });
}
