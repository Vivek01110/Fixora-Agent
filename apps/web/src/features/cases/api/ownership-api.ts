import {
  API_V1_PREFIX,
  bugProposalRecordSchema,
  caseSummarySchema,
  demoClockStateSchema,
  engineeringTicketRecordSchema,
  followUpSweepResultSchema,
  knowledgeSearchResultSchema,
  type AddCaseEvidenceRequest,
  type ApplyProposalEditRequest,
  type BugProposalRecord,
  type CaseSummary,
  type ConfirmVerificationRequest,
  type DemoClockState,
  type EngineeringTicketRecord,
  type FollowUpSweepResult,
  type KnowledgeSearchResult,
  type UnlinkDuplicateRequest,
  type UpdateTicketStatusRequest,
} from '@resolveai/shared';
import { z } from 'zod';
import { fetchValidatedJson } from '@/lib/api-client';

export async function updateTicketStatusApi(
  caseId: string,
  ticketId: string,
  input: UpdateTicketStatusRequest,
): Promise<EngineeringTicketRecord> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/tickets/${ticketId}`,
    z.object({ ticket: engineeringTicketRecordSchema }),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return res.ticket;
}

export function unlinkDuplicateApi(
  caseId: string,
  input: UnlinkDuplicateRequest,
): Promise<{ unlinked: boolean }> {
  return fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/duplicate/unlink`,
    z.object({ unlinked: z.boolean() }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export async function confirmVerificationApi(
  caseId: string,
  input: ConfirmVerificationRequest,
): Promise<CaseSummary> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/verify/confirm`,
    z.object({ case: caseSummarySchema }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return res.case;
}

export function fetchDemoClockApi(): Promise<DemoClockState> {
  return fetchValidatedJson(`${API_V1_PREFIX}/demo/clock`, demoClockStateSchema);
}

export function advanceDemoTimeApi(
  hours: number,
): Promise<{ clock: DemoClockState; sweep: FollowUpSweepResult }> {
  return fetchValidatedJson(
    `${API_V1_PREFIX}/demo/advance-time`,
    z.object({ clock: demoClockStateSchema, sweep: followUpSweepResultSchema }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hours }),
    },
  );
}

export function searchKnowledgeApi(query: string): Promise<KnowledgeSearchResult> {
  const qs = encodeURIComponent(query);
  return fetchValidatedJson(`${API_V1_PREFIX}/knowledge/search?q=${qs}`, knowledgeSearchResultSchema);
}

export type AgentTriggerAction = 'message' | 'evidence' | 'investigate' | 'fix' | 'specify' | 'verify';

export function runAgentActionApi(
  caseId: string,
  trigger: AgentTriggerAction,
): Promise<{ queued: boolean; trigger: string }> {
  return fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/agent/run`,
    z.object({ queued: z.boolean(), trigger: z.string() }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trigger }),
    },
  );
}

export function addCaseEvidenceApi(
  caseId: string,
  input: AddCaseEvidenceRequest,
): Promise<{ id: string }> {
  return fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/evidence`,
    z.object({ evidence: z.object({ id: z.string().uuid() }) }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  ).then((res) => res.evidence);
}

export async function applyProposalEditApi(
  caseId: string,
  input: ApplyProposalEditRequest,
): Promise<BugProposalRecord> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/proposals/apply`,
    z.object({ proposal: bugProposalRecordSchema }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return res.proposal;
}
