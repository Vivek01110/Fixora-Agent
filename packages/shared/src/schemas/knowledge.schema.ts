import { z } from 'zod';

export const KNOWLEDGE_SOURCE_TYPES = [
  'resolved_case',
  'product_doc',
  'prd',
  'business_rule',
  'human_correction',
] as const;

export type KnowledgeSourceType = (typeof KNOWLEDGE_SOURCE_TYPES)[number];
export const knowledgeSourceTypeSchema = z.enum(KNOWLEDGE_SOURCE_TYPES);

export const KNOWLEDGE_STATUSES = ['active', 'superseded', 'disputed'] as const;
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];
export const knowledgeStatusSchema = z.enum(KNOWLEDGE_STATUSES);

export const knowledgeItemRecordSchema = z.object({
  id: z.string().uuid(),
  sourceType: knowledgeSourceTypeSchema,
  sourceId: z.string().min(1),
  source: z.string().min(1),
  title: z.string().min(1),
  content: z.string().min(1),
  status: knowledgeStatusSchema,
  isApproved: z.boolean(),
  supersedesId: z.string().uuid().nullable(),
  conflictWithId: z.string().uuid().nullable(),
  sourceDate: z.string().datetime(),
  score: z.number().optional(),
});

export const knowledgeSearchResultSchema = z.object({
  query: z.string(),
  hits: z.array(knowledgeItemRecordSchema),
  unresolvedConflicts: z.array(knowledgeItemRecordSchema),
});

export const resolveKnowledgeConflictRequestSchema = z.object({
  winningItemId: z.string().uuid(),
  resolutionNote: z.string().trim().min(5).max(1500),
});

export const duplicateCandidateSchema = z.object({
  caseId: z.string().uuid(),
  caseNumber: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  state: z.string(),
  closedAt: z.string().datetime().nullable(),
  similarityScore: z.number(),
});

export const duplicateJudgeModelOutputSchema = z.object({
  isDuplicate: z.boolean(),
  canonicalCaseId: z.string().uuid().nullable(),
  confidence: z.number().min(0).max(1),
  matchingEvidence: z.array(z.string()),
  reasoning: z.string().min(1),
});

export const duplicateLinkRecordSchema = z.object({
  canonicalCaseId: z.string().uuid(),
  canonicalCaseNumber: z.string().min(1),
  canonicalTitle: z.string().min(1),
  matchingEvidence: z.array(z.string()),
});

export const unlinkDuplicateRequestSchema = z.object({
  reason: z.string().trim().min(5, 'Reason for unlinking is required').max(1500),
});

export type KnowledgeItemRecord = z.infer<typeof knowledgeItemRecordSchema>;
export type KnowledgeSearchResult = z.infer<typeof knowledgeSearchResultSchema>;
export type ResolveKnowledgeConflictRequest = z.infer<typeof resolveKnowledgeConflictRequestSchema>;
export type DuplicateCandidate = z.infer<typeof duplicateCandidateSchema>;
export type DuplicateJudgeModelOutput = z.infer<typeof duplicateJudgeModelOutputSchema>;
export type DuplicateLinkRecord = z.infer<typeof duplicateLinkRecordSchema>;
export type UnlinkDuplicateRequest = z.infer<typeof unlinkDuplicateRequestSchema>;
