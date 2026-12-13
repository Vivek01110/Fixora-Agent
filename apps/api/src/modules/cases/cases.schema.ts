import { z } from 'zod';

export {
  addCaseEvidenceSchema,
  caseDetailResponseSchema,
  caseListResponseSchema,
  caseSummarySchema,
  createCaseRequestSchema,
  overrideClassificationSchema,
  postCaseMessageSchema,
  transitionCaseRequestSchema,
  type AddCaseEvidenceRequest,
  type CaseDetailResponse,
  type CaseListResponse,
  type CaseSummary,
  type CreateCaseRequest,
  type OverrideClassificationRequest,
  type PostCaseMessageRequest,
  type TransitionCaseRequest,
} from '@resolveai/shared';

export const caseIdParamSchema = z.object({
  id: z.string().uuid('Case ID must be a valid UUID'),
});
