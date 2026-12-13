import { z } from 'zod';

export {
  addCaseEvidenceSchema,
  applyProposalEditRequestSchema,
  approvalDecisionRequestSchema,
  caseDetailResponseSchema,
  caseListResponseSchema,
  caseSummarySchema,
  confirmVerificationRequestSchema,
  createCaseRequestSchema,
  overrideClassificationSchema,
  postCaseMessageSchema,
  resolveConflictRequestSchema,
  transitionCaseRequestSchema,
  unlinkDuplicateRequestSchema,
  updateTicketStatusRequestSchema,
  type AddCaseEvidenceRequest,
  type ApplyProposalEditRequest,
  type ApprovalDecisionRequest,
  type CaseDetailResponse,
  type CaseListResponse,
  type CaseSummary,
  type ConfirmVerificationRequest,
  type CreateCaseRequest,
  type OverrideClassificationRequest,
  type PostCaseMessageRequest,
  type ResolveConflictRequest,
  type TransitionCaseRequest,
  type UnlinkDuplicateRequest,
  type UpdateTicketStatusRequest,
} from '@resolveai/shared';

export const triggerAgentActionRequestSchema = z.object({
  trigger: z.enum(['message', 'evidence', 'investigate', 'fix', 'specify', 'verify']),
});

export type TriggerAgentActionRequest = z.infer<typeof triggerAgentActionRequestSchema>;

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

export const ticketIdParamSchema = z.object({
  id: z.string().uuid('Case ID must be a valid UUID'),
  ticketId: z.string().uuid('Ticket ID must be a valid UUID'),
});
