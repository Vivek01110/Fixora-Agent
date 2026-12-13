import {
  API_V1_PREFIX,
  caseDetailResponseSchema,
  caseListResponseSchema,
  caseSummarySchema,
  type CaseDetailResponse,
  type CaseListResponse,
  type CaseSummary,
  type CreateCaseRequest,
  type OverrideClassificationRequest,
  type PostCaseMessageRequest,
  type TransitionCaseRequest,
} from '@resolveai/shared';
import { z } from 'zod';
import { fetchValidatedJson } from '@/lib/api-client';

const singleCaseResponseSchema = z.object({
  case: caseSummarySchema,
});

const createdIdResponseSchema = z.object({
  id: z.string().uuid(),
});

export function fetchCasesList(): Promise<CaseListResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/cases`, caseListResponseSchema);
}

export async function createCase(input: CreateCaseRequest): Promise<CaseSummary> {
  const res = await fetchValidatedJson(`${API_V1_PREFIX}/cases`, singleCaseResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return res.case;
}

export function fetchCaseDetail(caseId: string): Promise<CaseDetailResponse> {
  return fetchValidatedJson(`${API_V1_PREFIX}/cases/${caseId}`, caseDetailResponseSchema);
}

export async function transitionCaseState(
  caseId: string,
  input: TransitionCaseRequest,
): Promise<CaseSummary> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/transitions`,
    singleCaseResponseSchema,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return res.case;
}

export async function postCaseMessage(
  caseId: string,
  input: PostCaseMessageRequest,
): Promise<{ id: string }> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/messages`,
    z.object({ message: createdIdResponseSchema }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return res.message;
}

export async function overrideCaseClassification(
  caseId: string,
  input: OverrideClassificationRequest,
): Promise<{ id: string }> {
  const res = await fetchValidatedJson(
    `${API_V1_PREFIX}/cases/${caseId}/classification/override`,
    z.object({ classification: createdIdResponseSchema }),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return res.classification;
}
