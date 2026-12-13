import { z } from 'zod';
import { CASE_STATES } from '../constants/cases.js';

const caseStateSchema = z.enum(CASE_STATES);

export const CASE_CLASSIFICATIONS = [
  'bug',
  'new_feature',
  'enhancement',
  'config_or_operational',
  'duplicate',
] as const;

export type CaseClassification = (typeof CASE_CLASSIFICATIONS)[number];

export const caseClassificationSchema = z.enum(CASE_CLASSIFICATIONS);

export const runCaseAgentPayloadSchema = z.object({
  caseId: z.string().uuid(),
  trigger: z
    .enum(['created', 'message', 'evidence', 'investigate', 'fix', 'specify', 'verify', 'resume'])
    .default('message'),
  approvalResume: z
    .object({
      approvalId: z.string().uuid(),
      action: z.enum(['approve', 'reject', 'request_changes']),
      comment: z.string(),
      decidedBy: z.string().uuid(),
    })
    .optional(),
  requestId: z.string().optional(),
});

export const caseFactSummarySchema = z.object({
  id: z.string().uuid(),
  factKey: z.string().min(1),
  value: z.string().min(1),
  source: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

export const openQuestionSummarySchema = z.object({
  id: z.string().uuid(),
  question: z.string().min(1),
  status: z.enum(['open', 'answered', 'dismissed']),
  answer: z.string().nullable(),
});

export const hypothesisSummarySchema = z.object({
  id: z.string().uuid(),
  statement: z.string().min(1),
  status: z.enum(['proposed', 'testing', 'confirmed', 'rejected']),
  confidence: z.number().min(0).max(1),
});

export const decisionSummarySchema = z.object({
  id: z.string().uuid(),
  decisionType: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  supersedesId: z.string().uuid().nullable(),
  createdAt: z.string().datetime(),
});

export const evidenceSummarySchema = z.object({
  id: z.string().uuid(),
  sourceType: z.string().min(1),
  sourceRef: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
});

export const recentMessageSummarySchema = z.object({
  id: z.string().uuid(),
  senderRole: z.string().min(1),
  content: z.string().min(1),
  suggestedReplies: z.array(z.string()).optional(),
  createdAt: z.string().datetime(),
});

export const classificationRecordSchema = z.object({
  id: z.string().uuid(),
  category: caseClassificationSchema,
  rationale: z.string().min(1),
  evidenceIds: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  whatWouldChangeDecision: z.string(),
  isCurrent: z.boolean(),
  supersedesId: z.string().uuid().nullable(),
  createdBy: z.string().min(1),
  createdAt: z.string().datetime(),
});

export const caseFileSummarySchema = z.object({
  caseId: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().min(1),
  state: caseStateSchema,
  facts: z.array(caseFactSummarySchema),
  openQuestions: z.array(openQuestionSummarySchema),
  hypotheses: z.array(hypothesisSummarySchema),
  decisions: z.array(decisionSummarySchema),
  evidence: z.array(evidenceSummarySchema),
  recentMessages: z.array(recentMessageSummarySchema),
  totalMessageCount: z.number().int().nonnegative(),
});

export const intakeModelOutputSchema = z.object({
  inferredIntent: z.string().min(3),
  missingInformation: z.array(z.string().min(2)),
  challengedAssumptions: z.array(z.string().min(2)),
  extractedFacts: z.array(
    z.object({
      factKey: z.string().min(1),
      value: z.string().min(1),
      source: z.string().min(1),
    }),
  ),
  questions: z
    .array(z.string().min(5))
    .transform((items) => items.slice(0, 2)),
  suggestedReplies: z
    .array(z.string().min(3))
    .optional()
    .default([])
    .transform((items) => items.slice(0, 4)),
  isSufficient: z.boolean(),
  agentReply: z.string().min(5),
});

export const classificationModelOutputSchema = z.object({
  label: caseClassificationSchema,
  explanation: z.string().min(10),
  evidenceIds: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  whatWouldChangeDecision: z.string().min(5),
});

export const postCaseMessageSchema = z.object({
  content: z.string().trim().min(2, 'Message cannot be empty').max(4000),
});

export const addCaseEvidenceSchema = z.object({
  sourceType: z.string().trim().min(2).max(50),
  sourceRef: z.string().trim().min(2).max(255),
  title: z.string().trim().min(3).max(200),
  summary: z.string().trim().min(5).max(1000),
  content: z.string().trim().min(5).max(10000),
});

export const overrideClassificationSchema = z.object({
  category: caseClassificationSchema,
  reason: z.string().trim().min(5, 'Override reason must be at least 5 characters').max(1000),
});

export type RunCaseAgentPayload = z.infer<typeof runCaseAgentPayloadSchema>;
export type CaseFileSummary = z.infer<typeof caseFileSummarySchema>;
export type ClassificationRecord = z.infer<typeof classificationRecordSchema>;
export type IntakeModelOutput = z.infer<typeof intakeModelOutputSchema>;
export type ClassificationModelOutput = z.infer<typeof classificationModelOutputSchema>;
export type PostCaseMessageRequest = z.infer<typeof postCaseMessageSchema>;
export type AddCaseEvidenceRequest = z.infer<typeof addCaseEvidenceSchema>;
export type OverrideClassificationRequest = z.infer<typeof overrideClassificationSchema>;
