import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AddCaseEvidenceRequest,
  ApplyProposalEditRequest,
  ConfirmVerificationRequest,
  UnlinkDuplicateRequest,
  UpdateTicketStatusRequest,
} from '@resolveai/shared';
import {
  addCaseEvidenceApi,
  advanceDemoTimeApi,
  applyProposalEditApi,
  confirmVerificationApi,
  fetchDemoClockApi,
  runAgentActionApi,
  searchKnowledgeApi,
  unlinkDuplicateApi,
  updateTicketStatusApi,
  type AgentTriggerAction,
} from '../api/ownership-api';
import { caseDetailQueryKey, CASES_LIST_QUERY_KEY } from './useCases';

export function useUpdateTicketStatus(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { ticketId: string; input: UpdateTicketStatusRequest }) =>
      updateTicketStatusApi(caseId, vars.ticketId, vars.input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useUnlinkDuplicate(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UnlinkDuplicateRequest) => unlinkDuplicateApi(caseId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useConfirmVerification(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ConfirmVerificationRequest) => confirmVerificationApi(caseId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CASES_LIST_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useDemoClock() {
  return useQuery({
    queryKey: ['demo', 'clock'],
    queryFn: fetchDemoClockApi,
  });
}

export function useAdvanceDemoTime(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (hours: number) => advanceDemoTimeApi(hours),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['demo', 'clock'] });
      void qc.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
      void qc.invalidateQueries({ queryKey: CASES_LIST_QUERY_KEY });
    },
  });
}

export function useKnowledgeSearch(query: string) {
  return useQuery({
    queryKey: ['knowledge', 'search', query],
    queryFn: () => searchKnowledgeApi(query),
    enabled: query.trim().length > 0,
  });
}

export function useRunAgentAction(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (trigger: AgentTriggerAction) => runAgentActionApi(caseId, trigger),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useAddCaseEvidence(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AddCaseEvidenceRequest) => addCaseEvidenceApi(caseId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}

export function useApplyProposalEdit(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyProposalEditRequest) => applyProposalEditApi(caseId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: caseDetailQueryKey(caseId) });
    },
  });
}
