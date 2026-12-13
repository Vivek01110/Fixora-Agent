import { z } from 'zod';
import { CASE_PRIORITIES, CASE_STATES } from '../constants/cases.js';
import {
  caseFileSummarySchema,
  classificationRecordSchema,
  recentMessageSummarySchema,
} from './agent.schema.js';
import { userRoleSchema } from './auth.schema.js';
import { bugProposalRecordSchema, toolCallRecordSchema } from './investigation.schema.js';
import { duplicateLinkRecordSchema } from './knowledge.schema.js';
import { followUpRecordSchema, inAppNotificationRecordSchema } from './ownership.schema.js';
import {
  approvalRecordSchema,
  engineeringTicketRecordSchema,
  prdVersionRecordSchema,
  stakeholderConflictRecordSchema,
} from './prd.schema.js';

export const caseStateSchema = z.enum(CASE_STATES);
export const casePrioritySchema = z.enum(CASE_PRIORITIES);

export const createCaseRequestSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(200),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(5000),
  priority: casePrioritySchema.default('medium'),
});

export const transitionCaseRequestSchema = z.object({
  toState: caseStateSchema,
  reason: z.string().trim().max(1000).optional(),
});

export const caseSummarySchema = z.object({
  id: z.string().uuid(),
  caseNumber: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  state: caseStateSchema,
  priority: casePrioritySchema,
  requesterId: z.string().uuid(),
  requesterName: z.string().min(1),
  assigneeId: z.string().uuid().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const timelineEventTypeSchema = z.enum([
  'message',
  'audit_event',
  'decision',
  'classification',
  'case_fact',
  'evidence',
]);

export const timelineItemSchema = z.object({
  id: z.string().uuid(),
  kind: timelineEventTypeSchema,
  title: z.string().min(1),
  summary: z.string(),
  actorRole: userRoleSchema.or(z.literal('system')).or(z.literal('agent')),
  actorName: z.string().nullable(),
  fromState: caseStateSchema.nullable().optional(),
  toState: caseStateSchema.nullable().optional(),
  metadata: z.record(z.unknown()).optional(),
  createdAt: z.string().datetime(),
});

export const caseDetailResponseSchema = z.object({
  case: caseSummarySchema,
  allowedTransitions: z.array(caseStateSchema),
  timeline: z.array(timelineItemSchema),
  caseFile: caseFileSummarySchema,
  classifications: z.array(classificationRecordSchema),
  messages: z.array(recentMessageSummarySchema),
  toolCalls: z.array(toolCallRecordSchema),
  prdVersions: z.array(prdVersionRecordSchema).default([]),
  conflicts: z.array(stakeholderConflictRecordSchema).default([]),
  approvals: z.array(approvalRecordSchema).default([]),
  tickets: z.array(engineeringTicketRecordSchema).default([]),
  followUps: z.array(followUpRecordSchema).optional().default([]),
  notifications: z.array(inAppNotificationRecordSchema).optional().default([]),
  duplicateLink: duplicateLinkRecordSchema.nullable().optional(),
  proposals: z.array(bugProposalRecordSchema).optional().default([]),
});

export const caseListResponseSchema = z.object({
  cases: z.array(caseSummarySchema),
});

export type CreateCaseRequest = z.infer<typeof createCaseRequestSchema>;
export type TransitionCaseRequest = z.infer<typeof transitionCaseRequestSchema>;
export type CaseSummary = z.infer<typeof caseSummarySchema>;
export type TimelineItem = z.infer<typeof timelineItemSchema>;
export type CaseDetailResponse = z.infer<typeof caseDetailResponseSchema>;
export type CaseListResponse = z.infer<typeof caseListResponseSchema>;
