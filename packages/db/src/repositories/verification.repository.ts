import { and, eq } from 'drizzle-orm';
import {
  assertValidCaseTransition,
  ConflictError,
  NotFoundError,
  type CaseSummary,
  type UserRole,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, cases, decisions, feedback, followUps, messages, users } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';
import { KnowledgeRepository } from './knowledge.repository.js';
import { NotificationsRepository } from './notifications.repository.js';

export class VerificationRepository {
  constructor(private readonly db: DatabaseClient) {}

  async confirmOrReopenCase(input: {
    caseId: string;
    confirmed: boolean;
    comment: string;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }): Promise<CaseSummary> {
    const result = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ caseRow: cases, requesterName: users.name })
        .from(cases)
        .innerJoin(users, eq(cases.requesterId, users.id))
        .where(eq(cases.id, input.caseId))
        .limit(1);

      if (!current) throw new NotFoundError('Case not found');

      const targetState = input.confirmed ? 'closed' : 'reopened';
      assertValidCaseTransition(current.caseRow.state, targetState);

      const now = new Date();
      const [updated] = await tx
        .update(cases)
        .set({
          state: targetState,
          closedAt: input.confirmed ? now : current.caseRow.closedAt,
          updatedAt: now,
        })
        .where(and(eq(cases.id, input.caseId), eq(cases.state, current.caseRow.state)))
        .returning();

      if (!updated) throw new ConflictError('Case state changed concurrently');

      const [decisionRow] = await tx
        .insert(decisions)
        .values({
          caseId: updated.id,
          decisionType: input.confirmed ? 'verification_confirmed' : 'verification_failed',
          title: input.confirmed
            ? 'Delivery verified by requester'
            : 'Verification failed — case reopened with history',
          summary: input.comment,
          rationale: input.confirmed
            ? 'Original problem and acceptance criteria confirmed resolved.'
            : 'Delivered resolution failed requester verification; full case history preserved.',
          evidenceIds: [],
          decidedBy: input.actorId,
        })
        .returning({ id: decisions.id });

      await tx.insert(feedback).values({
        caseId: updated.id,
        decisionId: decisionRow?.id ?? null,
        userId: input.actorId,
        rating: input.confirmed ? 5 : 1,
        comment: input.comment,
        correction: input.confirmed ? null : 'reopen_failed_verification',
      });

      await tx.insert(messages).values({
        caseId: updated.id,
        senderId: input.actorId,
        senderRole: input.actorRole,
        content: input.confirmed
          ? `Verification confirmed: ${input.comment}`
          : `Verification failed (${input.comment}). Case reopened with prior investigation, PRD, and ticket history preserved.`,
        metadata: { kind: input.confirmed ? 'verification_confirmed' : 'verification_reopened' },
      });

      await tx
        .update(followUps)
        .set({ status: 'completed', completedAt: now })
        .where(and(eq(followUps.caseId, updated.id), eq(followUps.followUpType, 'verification_request')));

      await tx.insert(auditEvents).values({
        caseId: updated.id,
        actorId: input.actorId,
        actorRole: input.actorRole,
        eventType: input.confirmed ? 'case.verified_closed' : 'case.verification_reopened',
        entityType: 'case',
        entityId: updated.id,
        fromState: current.caseRow.state,
        toState: targetState,
        payload: { comment: input.comment },
        requestId: input.requestId ?? null,
      });

      return { updated, requesterName: current.requesterName };
    });

    const knowledgeRepo = new KnowledgeRepository(this.db);
    if (input.confirmed) {
      await knowledgeRepo.upsertItem({
        sourceType: 'resolved_case',
        sourceId: result.updated.id,
        source: `case:${result.updated.caseNumber}`,
        title: `Resolved ${result.updated.caseNumber}: ${result.updated.title}`,
        content: `${result.updated.description}\nVerified Resolution: ${input.comment}`,
        isApproved: true,
      });
    } else {
      await knowledgeRepo.upsertItem({
        sourceType: 'human_correction',
        sourceId: result.updated.id,
        source: `reopened:${result.updated.caseNumber}`,
        title: `Failed verification on ${result.updated.title}`,
        content: `Initial delivery did not solve ${result.updated.title}. Failure note: ${input.comment}`,
        isApproved: true,
      });

      const notificationsRepo = new NotificationsRepository(this.db);
      await notificationsRepo.createIfAbsent({
        caseId: result.updated.id,
        targetRole: 'engineer',
        notificationType: 'verification_failed',
        title: `Case reopened: ${result.updated.caseNumber}`,
        body: `Requester rejected verification: ${input.comment}`,
        idempotencyKey: `notif:reopen:${result.updated.id}:${Date.now()}`,
      });
    }

    await notifyCaseUpdated(this.db, result.updated.id);
    return {
      id: result.updated.id,
      caseNumber: result.updated.caseNumber,
      title: result.updated.title,
      description: result.updated.description,
      state: result.updated.state,
      priority: result.updated.priority,
      requesterId: result.updated.requesterId,
      requesterName: result.requesterName,
      assigneeId: result.updated.assigneeId,
      createdAt: result.updated.createdAt.toISOString(),
      updatedAt: result.updated.updatedAt.toISOString(),
    };
  }
}
