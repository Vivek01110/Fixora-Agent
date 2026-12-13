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

export function useCaseDetail(
  caseId: string,
  pollFallback = false,
): UseQueryResult<CaseDetailResponse, Error> {
  return useQuery({
    queryKey: caseDetailQueryKey(caseId),
    queryFn: () => fetchCaseDetail(caseId),
    enabled: caseId.length > 0,
    refetchInterval:
      typeof EventSource !== 'undefined' && pollFallback ? 1500 : false,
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
  const detailKey = caseDetailQueryKey(caseId);

  return useMutation({
    mutationFn: (input) => postCaseMessage(caseId, input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<CaseDetailResponse>(detailKey);
      if (previous) {
        const optimisticId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `optimistic-${Date.now()}`;
        queryClient.setQueryData<CaseDetailResponse>(detailKey, {
          ...previous,
          messages: [
            ...previous.messages,
            {
              id: optimisticId,
              senderRole: 'requester',
              content: input.content,
              suggestedReplies: [],
              createdAt: new Date().toISOString(),
            },
          ],
        });
      }
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context && typeof context === 'object' && 'previous' in context && context.previous) {
        queryClient.setQueryData(detailKey, context.previous);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: detailKey });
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
