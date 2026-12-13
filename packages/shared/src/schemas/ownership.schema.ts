import { z } from 'zod';

export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'blocked',
  'in_review',
  'done',
  'cancelled',
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const ticketStatusSchema = z.enum(TICKET_STATUSES);

export const updateTicketStatusRequestSchema = z.object({
  status: ticketStatusSchema,
  blockerReason: z.string().trim().max(1000).nullable().optional(),
  assignee: z.string().trim().max(200).nullable().optional(),
});

export const FOLLOW_UP_TYPES = [
  'stale_approval',
  'missing_info',
  'ticket_blocker',
  'requester_update',
  'verification_request',
  'escalation',
] as const;

export type FollowUpType = (typeof FOLLOW_UP_TYPES)[number];
export const followUpTypeSchema = z.enum(FOLLOW_UP_TYPES);

export const followUpRecordSchema = z.object({
  id: z.string().uuid(),
  caseId: z.string().uuid(),
  followUpType: followUpTypeSchema,
  targetRole: z.string().min(1),
  targetUserId: z.string().uuid().nullable(),
  channel: z.string().min(1),
  prompt: z.string().min(1),
  status: z.enum(['pending', 'completed', 'escalated']),
  attemptCount: z.number().int().min(1),
  maxAttempts: z.number().int().min(1),
  dueAt: z.string().datetime().nullable(),
  escalatedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

export const inAppNotificationRecordSchema = z.object({
  id: z.string().uuid(),
  caseId: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  targetRole: z.string().min(1),
  notificationType: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  isRead: z.boolean(),
  createdAt: z.string().datetime(),
});

export const advanceDemoClockRequestSchema = z.object({
  hours: z.number().min(1).max(720),
});

export const demoClockStateSchema = z.object({
  offsetHours: z.number(),
  simulatedNow: z.string().datetime(),
});

export const followUpSweepResultSchema = z.object({
  simulatedNow: z.string().datetime(),
  followUpsCreated: z.number().int().nonnegative(),
  notificationsCreated: z.number().int().nonnegative(),
  escalationsTriggered: z.number().int().nonnegative(),
});

export const followUpSweepPayloadSchema = z
  .object({
    triggeredBy: z.string().default('pg_boss'),
    simulatedNowIso: z.string().datetime().optional(),
  })
  .default({});

export const verificationReportModelOutputSchema = z.object({
  originalProblemMet: z.boolean(),
  passedCriteria: z.array(z.string()),
  failedCriteria: z.array(z.string()),
  summary: z.string().min(1),
  requesterPrompt: z.string().min(1),
});

export const confirmVerificationRequestSchema = z.object({
  confirmed: z.boolean(),
  comment: z.string().trim().min(3, 'Verification note must be at least 3 characters').max(2000),
});

export type UpdateTicketStatusRequest = z.infer<typeof updateTicketStatusRequestSchema>;
export type FollowUpRecord = z.infer<typeof followUpRecordSchema>;
export type InAppNotificationRecord = z.infer<typeof inAppNotificationRecordSchema>;
export type AdvanceDemoClockRequest = z.infer<typeof advanceDemoClockRequestSchema>;
export type DemoClockState = z.infer<typeof demoClockStateSchema>;
export type FollowUpSweepResult = z.infer<typeof followUpSweepResultSchema>;
export type VerificationReportModelOutput = z.infer<typeof verificationReportModelOutputSchema>;
export type ConfirmVerificationRequest = z.infer<typeof confirmVerificationRequestSchema>;
