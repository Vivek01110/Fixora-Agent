import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  ApprovalDecisionRequest,
  ApprovalRecord,
  CaseDetailResponse,
  CaseListResponse,
  CaseSummary,
  CreateCaseRequest,
  OverrideClassificationRequest,
  PostCaseMessageRequest,
  ResolveConflictRequest,
  TransitionCaseRequest,
} from '@resolveai/shared';
import {
  createCase,
  decideCaseApproval,
  fetchCaseDetail,
  fetchCasesList,
  overrideCaseClassification,
  postCaseMessage,
  resolveCaseConflict,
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

export function usePostCaseMessage(
  caseId: string,
): UseMutationResult<{ id: string }, Error, PostCaseMessageRequest> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input) => postCaseMessage(caseId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useResolveConflict(
  caseId: string,
): UseMutationResult<{ ok: boolean }, Error, { conflictId: string; input: ResolveConflictRequest }> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ conflictId, input }) => resolveCaseConflict(caseId, conflictId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useDecideApproval(
  caseId: string,
): UseMutationResult<ApprovalRecord, Error, { approvalId: string; input: ApprovalDecisionRequest }> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ approvalId, input }) => decideCaseApproval(caseId, approvalId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CASES_LIST_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useOverrideClassification(
  caseId: string,
): UseMutationResult<{ id: string }, Error, OverrideClassificationRequest> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input) => overrideCaseClassification(caseId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useResolveConflict(
  caseId: string,
): UseMutationResult<{ ok: boolean }, Error, { conflictId: string; input: ResolveConflictRequest }> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ conflictId, input }) => resolveCaseConflict(caseId, conflictId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useDecideApproval(
  caseId: string,
): UseMutationResult<ApprovalRecord, Error, { approvalId: string; input: ApprovalDecisionRequest }> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ approvalId, input }) => decideCaseApproval(caseId, approvalId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CASES_LIST_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}
