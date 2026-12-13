import { z } from 'zod';

export const prdAlternativeSchema = z.object({
  title: z.string().min(2),
  description: z.string().min(5),
  isAi: z.boolean(),
  tradeOffs: z.string().min(3),
});

export const prdRequirementSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(5),
  acceptanceCriteria: z.array(z.string().min(3)).min(1),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
});

export const prdSuccessMetricSchema = z.object({
  metric: z.string().min(3),
  baseline: z.string().min(1).default('unknown'),
  target: z.string().min(1).default('unknown'),
});

export const prdStructuredSchema = z.object({
  title: z.string().min(5),
  problem: z.string().min(10),
  users: z.array(z.string().min(2)).min(1),
  currentBaseline: z.string().min(1).default('unknown'),
  impactAndOutcome: z.string().min(5),
  evidence: z.array(z.string()),
  goals: z.array(z.string().min(3)).min(1),
  nonGoals: z.array(z.string().min(3)),
  challengedAssumptions: z.array(z.string()),
  existingCapabilities: z.array(z.string()),
  alternatives: z.array(prdAlternativeSchema).min(1),
  requirements: z.array(prdRequirementSchema).min(1),
  edgeCases: z.array(z.string().min(3)),
  dependencies: z.array(z.string()),
  openQuestions: z.array(z.string()),
  acceptanceCriteria: z.array(z.string().min(3)).min(1),
  successMetrics: z.array(prdSuccessMetricSchema).min(1),
  agreedDecisions: z.array(z.string()),
});

export const detectedConflictSchema = z.object({
  topic: z.string().min(3),
  stakeholderAName: z.string().min(1),
  stakeholderARole: z.string().min(1),
  statementA: z.string().min(5),
  recordedAAt: z.string(),
  stakeholderBName: z.string().min(1),
  stakeholderBRole: z.string().min(1),
  statementB: z.string().min(5),
  recordedBAt: z.string(),
  decisionOwnerRole: z.enum(['product_manager', 'approver', 'admin']).default('approver'),
});

export const pmSpecifyModelOutputSchema = z.object({
  prd: prdStructuredSchema,
  conflicts: z.array(detectedConflictSchema),
  summaryReply: z.string().min(5),
});

export const ticketBreakdownItemSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(3),
  description: z.string().min(5),
  acceptanceCriteria: z.array(z.string().min(3)).min(1),
  dependsOnKeys: z.array(z.string()),
});

export const pmTicketsModelOutputSchema = z.object({
  tickets: z.array(ticketBreakdownItemSchema).min(1),
});

export const prdVersionRecordSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().positive(),
  title: z.string().min(1),
  contentMd: z.string(),
  structuredData: prdStructuredSchema,
  diffSummary: z.string(),
  acceptanceCriteria: z.array(z.string()),
  successMetrics: z.array(z.string()),
  status: z.string(),
  supersedesId: z.string().uuid().nullable(),
  createdAt: z.string().datetime(),
});

export const stakeholderConflictRecordSchema = detectedConflictSchema.extend({
  id: z.string().uuid(),
  status: z.enum(['open', 'resolved']),
  resolutionOutcome: z.string().nullable(),
  resolvedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

export const approvalActionSchema = z.enum(['approve', 'reject', 'request_changes']);

export const approvalRecordSchema = z.object({
  id: z.string().uuid(),
  approvalType: z.string().min(1),
  targetType: z.string().min(1),
  targetId: z.string().uuid(),
  status: z.enum(['pending', 'approved', 'rejected']),
  requestedBy: z.string(),
  comment: z.string().nullable(),
  createdAt: z.string().datetime(),
  decidedAt: z.string().datetime().nullable(),
});

export const engineeringTicketRecordSchema = z.object({
  id: z.string().uuid(),
  externalId: z.string().nullable(),
  externalUrl: z.string().nullable(),
  title: z.string().min(1),
  description: z.string(),
  status: z.string(),
  acceptanceCriteria: z.array(z.string()),
  dependsOnTicketIds: z.array(z.string().uuid()),
  approvalId: z.string().uuid().nullable(),
  blockerReason: z.string().nullable().optional(),
  assignee: z.string().nullable().optional(),
  createdAt: z.string().datetime(),
});

export const resolveConflictRequestSchema = z.object({
  resolutionOutcome: z.string().trim().min(5, 'Resolution outcome is required').max(2000),
});

export const approvalDecisionRequestSchema = z.object({
  action: approvalActionSchema,
  comment: z.string().trim().min(3, 'Approval comment is required').max(1500),
});

export type PrdStructuredDocument = z.infer<typeof prdStructuredSchema>;
export type DetectedConflict = z.infer<typeof detectedConflictSchema>;
export type PmSpecifyModelOutput = z.infer<typeof pmSpecifyModelOutputSchema>;
export type PmTicketsModelOutput = z.infer<typeof pmTicketsModelOutputSchema>;
export type PrdVersionRecord = z.infer<typeof prdVersionRecordSchema>;
export type StakeholderConflictRecord = z.infer<typeof stakeholderConflictRecordSchema>;
export type ApprovalAction = z.infer<typeof approvalActionSchema>;
export type ApprovalRecord = z.infer<typeof approvalRecordSchema>;
export type EngineeringTicketRecord = z.infer<typeof engineeringTicketRecordSchema>;
export type ResolveConflictRequest = z.infer<typeof resolveConflictRequestSchema>;
export type ApprovalDecisionRequest = z.infer<typeof approvalDecisionRequestSchema>;
