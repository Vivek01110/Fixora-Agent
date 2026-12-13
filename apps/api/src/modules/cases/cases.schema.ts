import { z } from 'zod';

export {
  caseDetailResponseSchema,
  caseListResponseSchema,
  caseSummarySchema,
  createCaseRequestSchema,
  transitionCaseRequestSchema,
  type CaseDetailResponse,
  type CaseListResponse,
  type CaseSummary,
  type CreateCaseRequest,
  type TransitionCaseRequest,
} from '@resolveai/shared';

export const caseIdParamSchema = z.object({
  id: z.string().uuid('Case ID must be a valid UUID'),
});
