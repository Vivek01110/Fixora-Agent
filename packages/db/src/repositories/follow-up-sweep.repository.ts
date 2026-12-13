import { and, eq, lte, ne } from 'drizzle-orm';
import {
  canTransitionCase,
  type FollowUpSweepResult,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import {
  approvals,
  auditEvents,
  cases,
  followUps,
  messages,
  openQuestions,
  tickets,
} from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';
import { FollowUpsRepository } from './follow-ups.repository.js';
import { NotificationsRepository } from './notifications.repository.js';

const STALE_THRESHOLD_MS = 24 * 3600_000;
const ESCALATION_GRACE_MS = 48 * 3600_000;

/**
 * Idempotent scheduled sweep executed by pg-boss or demo clock advance.
 * Checks stale approvals, missing-info questions, blocked tickets, and escalates
 * cases whose follow-up reminders exceed maxAttempts.
 */
export async function runScheduledFollowUpSweep(
  db: DatabaseClient,
  simulatedNowOverride?: Date,
): Promise<FollowUpSweepResult> {
  const followUpsRepo = new FollowUpsRepository(db);
  const notificationsRepo = new NotificationsRepository(db);

  const effectiveNow =
    simulatedNowOverride ?? new Date((await followUpsRepo.getClockState()).simulatedNow);
  const cutoff = new Date(effectiveNow.getTime() - STALE_THRESHOLD_MS);
  const escalationCutoff = new Date(effectiveNow.getTime() - ESCALATION_GRACE_MS);

  let followUpsCreated = 0;
  let notificationsCreated = 0;
  let escalationsTriggered = 0;

  // 1. Stale pending approvals -> follow up with approver + notify requester
  const staleApprovals = await db
    .select({ approval: approvals, caseRow: cases })
    .from(approvals)
    .innerJoin(cases, eq(approvals.caseId, cases.id))
    .where(and(eq(approvals.status, 'pending'), lte(approvals.createdAt, cutoff)));

  for (const { approval, caseRow } of staleApprovals) {
    if (caseRow.state === 'closed' || caseRow.state === 'escalated') continue;
    const res = await followUpsRepo.createIdempotent({
      caseId: caseRow.id,
      followUpType: 'stale_approval',
      idempotencyKey: `stale_approval:${approval.id}:1`,
      targetRole: 'approver',
      prompt: `Pending PRD approval on ${caseRow.caseNumber} (${caseRow.title}) requires approver sign-off.`,
      dueAt: new Date(approval.createdAt.getTime() + ESCALATION_GRACE_MS),
      attemptCount: 1,
      maxAttempts: 2,
      metadata: { approvalId: approval.id },
    });
    if (res.created) {
      followUpsCreated += 1;
      const notif = await notificationsRepo.createIfAbsent({
        caseId: caseRow.id,
        targetRole: 'approver',
        notificationType: 'stale_approval',
        title: `Approval reminder: ${caseRow.caseNumber}`,
        body: `Approval is awaiting review so engineering delivery can proceed.`,
        idempotencyKey: `notif:stale_approval:${approval.id}:1`,
      });
      if (notif.created) notificationsCreated += 1;

      const reqNotif = await notificationsRepo.createIfAbsent({
        caseId: caseRow.id,
        userId: caseRow.requesterId,
        targetRole: 'requester',
        notificationType: 'requester_update',
        title: `Update on ${caseRow.caseNumber}: awaiting stakeholder approval`,
        body: `We sent a reminder to the approver regarding your request.`,
        idempotencyKey: `notif:req_update:approval:${approval.id}:1`,
      });
      if (reqNotif.created) notificationsCreated += 1;
    }
  }

  // 2. Unanswered open questions -> request missing info from requester
  const staleQuestions = await db
    .select({ question: openQuestions, caseRow: cases })
    .from(openQuestions)
    .innerJoin(cases, eq(openQuestions.caseId, cases.id))
    .where(and(eq(openQuestions.status, 'open'), lte(openQuestions.createdAt, cutoff)));

  for (const { question, caseRow } of staleQuestions) {
    if (caseRow.state === 'closed' || caseRow.state === 'escalated') continue;
    const res = await followUpsRepo.createIdempotent({
      caseId: caseRow.id,
      followUpType: 'missing_info',
      idempotencyKey: `missing_info:${question.id}:1`,
      targetRole: 'requester',
      targetUserId: caseRow.requesterId,
      prompt: `Waiting on missing info for ${caseRow.caseNumber}: ${question.question}`,
      dueAt: new Date(question.createdAt.getTime() + ESCALATION_GRACE_MS),
      attemptCount: 1,
      maxAttempts: 2,
      metadata: { questionId: question.id },
    });
    if (res.created) {
      followUpsCreated += 1;
      const notif = await notificationsRepo.createIfAbsent({
        caseId: caseRow.id,
        userId: caseRow.requesterId,
        targetRole: 'requester',
        notificationType: 'missing_info',
        title: `More information needed on ${caseRow.caseNumber}`,
        body: question.question,
        idempotencyKey: `notif:missing_info:${question.id}:1`,
      });
      if (notif.created) notificationsCreated += 1;
    }
  }

  // 3. Blocked engineering tickets -> follow up with engineer
  const blockedTickets = await db
    .select({ ticket: tickets, caseRow: cases })
    .from(tickets)
    .innerJoin(cases, eq(tickets.caseId, cases.id))
    .where(and(eq(tickets.status, 'blocked'), lte(tickets.updatedAt, cutoff)));

  for (const { ticket, caseRow } of blockedTickets) {
    if (caseRow.state === 'closed' || caseRow.state === 'escalated') continue;
    const res = await followUpsRepo.createIdempotent({
      caseId: caseRow.id,
      followUpType: 'ticket_blocker',
      idempotencyKey: `ticket_blocker:${ticket.id}:1`,
      targetRole: 'engineer',
      prompt: `Ticket "${ticket.title}" is blocked${ticket.blockerReason ? `: ${ticket.blockerReason}` : ''}.`,
      dueAt: new Date(ticket.updatedAt.getTime() + ESCALATION_GRACE_MS),
      attemptCount: 1,
      maxAttempts: 2,
      metadata: { ticketId: ticket.id },
    });
    if (res.created) followUpsCreated += 1;
  }

  // 4. Escalate overdue follow-ups past limit (or overdue grace window)
  const overdueFollowUps = await db
    .select({ followUp: followUps, caseRow: cases })
    .from(followUps)
    .innerJoin(cases, eq(followUps.caseId, cases.id))
    .where(
      and(
        eq(followUps.status, 'pending'),
        ne(cases.state, 'closed'),
        ne(cases.state, 'escalated'),
        lte(followUps.dueAt, effectiveNow),
      ),
    );

  for (const { followUp, caseRow } of overdueFollowUps) {
    if (followUp.createdAt > escalationCutoff && followUp.dueAt && followUp.dueAt > effectiveNow) {
      continue;
    }
    const nextAttempt = followUp.attemptCount + 1;
    const reachedLimit = nextAttempt >= followUp.maxAttempts;

    if (!reachedLimit) {
      await db
        .update(followUps)
        .set({
          attemptCount: nextAttempt,
          dueAt: new Date(effectiveNow.getTime() + STALE_THRESHOLD_MS),
        })
        .where(eq(followUps.id, followUp.id));
      continue;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(followUps)
        .set({ status: 'escalated', escalatedAt: effectiveNow, attemptCount: nextAttempt })
        .where(eq(followUps.id, followUp.id));

      if (canTransitionCase(caseRow.state, 'escalated')) {
        await tx
          .update(cases)
          .set({ state: 'escalated', updatedAt: effectiveNow })
          .where(eq(cases.id, caseRow.id));

        await tx.insert(auditEvents).values({
          caseId: caseRow.id,
          actorId: null,
          actorRole: 'system',
          eventType: 'case.auto_escalated',
          entityType: 'follow_up',
          entityId: followUp.id,
          fromState: caseRow.state,
          toState: 'escalated',
          payload: { reason: followUp.prompt, attemptCount: nextAttempt },
        });
      }

      await tx.insert(messages).values({
        caseId: caseRow.id,
        senderRole: 'agent',
        content: `Escalated ${caseRow.caseNumber} after follow-up limit (${nextAttempt}/${followUp.maxAttempts}): ${followUp.prompt}`,
        metadata: { kind: 'auto_escalation', followUpId: followUp.id },
      });
    });

    const escNotif = await notificationsRepo.createIfAbsent({
      caseId: caseRow.id,
      userId: caseRow.requesterId,
      targetRole: 'requester',
      notificationType: 'escalation',
      title: `Escalated: ${caseRow.caseNumber}`,
      body: `Follow-up SLA limit reached. Escalated for manual intervention.`,
      idempotencyKey: `notif:escalation:${followUp.id}`,
    });
    if (escNotif.created) notificationsCreated += 1;
    escalationsTriggered += 1;
    await notifyCaseUpdated(db, caseRow.id);
  }

  return {
    simulatedNow: effectiveNow.toISOString(),
    followUpsCreated,
    notificationsCreated,
    escalationsTriggered,
  };
}
