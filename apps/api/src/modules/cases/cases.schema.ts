import { z } from 'zod';

export {
  addCaseEvidenceSchema,
  approvalDecisionRequestSchema,
  caseDetailResponseSchema,
  caseListResponseSchema,
  caseSummarySchema,
  createCaseRequestSchema,
  overrideClassificationSchema,
  postCaseMessageSchema,
  resolveConflictRequestSchema,
  transitionCaseRequestSchema,
  type AddCaseEvidenceRequest,
  type ApprovalDecisionRequest,
  type CaseDetailResponse,
  type CaseListResponse,
  type CaseSummary,
  type CreateCaseRequest,
  type OverrideClassificationRequest,
  type PostCaseMessageRequest,
  type ResolveConflictRequest,
  type TransitionCaseRequest,
} from '@resolveai/shared';

export const caseIdParamSchema = z.object({
  id: z.string().uuid('Case ID must be a valid UUID'),
});

export const conflictIdParamSchema = z.object({
  id: z.string().uuid('Case ID must be a valid UUID'),
  conflictId: z.string().uuid('Conflict ID must be a valid UUID'),
});

export const approvalIdParamSchema = z.object({
  id: z.string().uuid('Case ID must be a valid UUID'),
  approvalId: z.string().uuid('Approval ID must be a valid UUID'),
});
