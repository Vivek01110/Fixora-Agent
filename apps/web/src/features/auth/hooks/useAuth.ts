import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AdminCreateUserRequest,
  AuthSessionResponse,
  InAppNotificationRecord,
  LoginRequest,
  RegisterRequest,
  UserPublic,
  UsersListResponse,
} from '@resolveai/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  createTeamUser,
  fetchCurrentSession,
  fetchMyNotifications,
  fetchTeamUsers,
  loginWithPassword,
  logoutSession,
  markNotificationReadApi,
  registerAccount,
} from '../api/auth-api';

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;
export const TEAM_USERS_QUERY_KEY = ['users', 'list'] as const;
export const MY_NOTIFICATIONS_QUERY_KEY = ['notifications', 'mine'] as const;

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
      void queryClient.invalidateQueries({ queryKey: MY_NOTIFICATIONS_QUERY_KEY });
    },
  });
}

export function useRegister(): UseMutationResult<AuthSessionResponse, Error, RegisterRequest> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: registerAccount,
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
      queryClient.removeQueries({ queryKey: ['cases'] });
      queryClient.removeQueries({ queryKey: MY_NOTIFICATIONS_QUERY_KEY });
      queryClient.removeQueries({ queryKey: TEAM_USERS_QUERY_KEY });
    },
  });
}

export function useTeamUsers(enabled: boolean): UseQueryResult<UsersListResponse, Error> {
  return useQuery({
    queryKey: TEAM_USERS_QUERY_KEY,
    queryFn: fetchTeamUsers,
    enabled,
  });
}

export function useCreateTeamUser(): UseMutationResult<
  UserPublic,
  Error,
  AdminCreateUserRequest
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createTeamUser,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: TEAM_USERS_QUERY_KEY });
    },
  });
}

export function useMyNotifications(
  enabled: boolean,
): UseQueryResult<InAppNotificationRecord[], Error> {
  return useQuery({
    queryKey: MY_NOTIFICATIONS_QUERY_KEY,
    queryFn: fetchMyNotifications,
    enabled,
    refetchInterval: enabled ? 20_000 : false,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markNotificationReadApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MY_NOTIFICATIONS_QUERY_KEY });
    },
  });
}
