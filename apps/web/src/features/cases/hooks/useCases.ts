import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  CaseDetailResponse,
  CaseListResponse,
  CaseSummary,
  CreateCaseRequest,
  TransitionCaseRequest,
} from '@resolveai/shared';
import {
  createCase,
  fetchCaseDetail,
  fetchCasesList,
  transitionCaseState,
} from '../api/cases-api';

export const CASES_LIST_QUERY_KEY = ['cases', 'list'] as const;

export function caseDetailQueryKey(caseId: string): readonly ['cases', 'detail', string] {
  return ['cases', 'detail', caseId];
}

export function useCasesList(): UseQueryResult<CaseListResponse, Error> {
  return useQuery({
    queryKey: CASES_LIST_QUERY_KEY,
    queryFn: fetchCasesList,
  });
}

export function useCaseDetail(caseId: string): UseQueryResult<CaseDetailResponse, Error> {
  return useQuery({
    queryKey: caseDetailQueryKey(caseId),
    queryFn: () => fetchCaseDetail(caseId),
    enabled: caseId.length > 0,
  });
}

export function useCreateCase(): UseMutationResult<CaseSummary, Error, CreateCaseRequest> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createCase,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CASES_LIST_QUERY_KEY });
    },
  });
}

export function useTransitionCase(
  caseId: string,
): UseMutationResult<CaseSummary, Error, TransitionCaseRequest> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input) => transitionCaseState(caseId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CASES_LIST_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}
