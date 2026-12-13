import { and, asc, count, desc, eq } from 'drizzle-orm';
import {
  NotFoundError,
  type DetectedConflict,
  type StakeholderConflictRecord,
  type UserRole,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, caseConflicts, decisions } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

export class ConflictsRepository {
  constructor(private readonly db: DatabaseClient) {}

  async recordConflicts(
    caseId: string,
    items: readonly DetectedConflict[],
    requestId?: string | null,
  ): Promise<void> {
    if (items.length === 0) return;

    await this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ topic: caseConflicts.topic })
        .from(caseConflicts)
        .where(eq(caseConflicts.caseId, caseId));
      const knownTopics = new Set(existing.map((e) => e.topic.toLowerCase()));

      for (const item of items) {
        if (knownTopics.has(item.topic.toLowerCase())) continue;
        const [inserted] = await tx
          .insert(caseConflicts)
          .values({
            caseId,
            topic: item.topic,
            stakeholderAName: item.stakeholderAName,
            stakeholderARole: item.stakeholderARole,
            statementA: item.statementA,
            recordedAAt: item.recordedAAt,
            stakeholderBName: item.stakeholderBName,
            stakeholderBRole: item.stakeholderBRole,
            statementB: item.statementB,
            recordedBAt: item.recordedBAt,
            decisionOwnerRole: item.decisionOwnerRole,
            status: 'open',
          })
          .returning({ id: caseConflicts.id });

        if (inserted) {
          await tx.insert(auditEvents).values({
            caseId,
            actorId: null,
            actorRole: 'agent',
            eventType: 'conflict.detected',
            entityType: 'case_conflict',
            entityId: inserted.id,
            payload: { topic: item.topic, decisionOwnerRole: item.decisionOwnerRole },
            requestId: requestId ?? null,
          });
        }
      }
    });

    await notifyCaseUpdated(this.db, caseId);
  }

  async listConflicts(caseId: string): Promise<StakeholderConflictRecord[]> {
    const rows = await this.db
      .select()
      .from(caseConflicts)
      .where(eq(caseConflicts.caseId, caseId))
      .orderBy(asc(caseConflicts.createdAt));

    return rows.map((r) => ({
      id: r.id,
      topic: r.topic,
      stakeholderAName: r.stakeholderAName,
      stakeholderARole: r.stakeholderARole,
      statementA: r.statementA,
      recordedAAt: r.recordedAAt,
      stakeholderBName: r.stakeholderBName,
      stakeholderBRole: r.stakeholderBRole,
      statementB: r.statementB,
      recordedBAt: r.recordedBAt,
      decisionOwnerRole:
        r.decisionOwnerRole === 'product_manager' || r.decisionOwnerRole === 'admin'
          ? r.decisionOwnerRole
          : 'approver',
      status: r.status === 'resolved' ? 'resolved' : 'open',
      resolutionOutcome: r.resolutionOutcome,
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async countOpenConflicts(caseId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(caseConflicts)
      .where(and(eq(caseConflicts.caseId, caseId), eq(caseConflicts.status, 'open')));
    return Number(row?.total ?? 0);
  }

  async resolveConflict(input: {
    caseId: string;
    conflictId: string;
    resolutionOutcome: string;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(caseConflicts)
        .where(and(eq(caseConflicts.id, input.conflictId), eq(caseConflicts.caseId, input.caseId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Stakeholder conflict not found');
      }

      await tx
        .update(caseConflicts)
        .set({
          status: 'resolved',
          resolutionOutcome: input.resolutionOutcome,
          resolvedBy: input.actorId,
          resolvedAt: new Date(),
        })
        .where(eq(caseConflicts.id, input.conflictId));

      const [priorDecision] = await tx
        .select()
        .from(decisions)
        .where(eq(decisions.caseId, input.caseId))
        .orderBy(desc(decisions.createdAt))
        .limit(1);

      await tx.insert(decisions).values({
        caseId: input.caseId,
        decisionType: 'conflict_resolution',
        title: `Resolved conflict: ${existing.topic}`,
        summary: input.resolutionOutcome,
        rationale: `Preserved both ${existing.stakeholderAName} and ${existing.stakeholderBName} positions.`,
        supersedesId: priorDecision?.id ?? null,
        decidedBy: input.actorId,
      });

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: input.actorId,
        actorRole: input.actorRole,
        eventType: 'conflict.resolved',
        entityType: 'case_conflict',
        entityId: input.conflictId,
        payload: { topic: existing.topic, resolutionOutcome: input.resolutionOutcome },
        requestId: input.requestId ?? null,
      });
    });

    await notifyCaseUpdated(this.db, input.caseId);
  }
}
