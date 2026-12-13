import { and, asc, eq } from 'drizzle-orm';
import {
  ConflictError,
  NotFoundError,
  type ApprovalAction,
  type ApprovalRecord,
  type UserRole,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { approvals, auditEvents, prdVersions } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';
import { ConflictsRepository } from './conflicts.repository.js';
import { KnowledgeRepository } from './knowledge.repository.js';

function mapApprovalRow(r: typeof approvals.$inferSelect): ApprovalRecord {
  return {
    id: r.id,
    approvalType: r.approvalType,
    targetType: r.targetType,
    targetId: r.targetId,
    status: r.status,
    requestedBy: r.requestedBy,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
  };
}

export class ApprovalsRepository {
  private readonly conflictsRepo: ConflictsRepository;

  constructor(private readonly db: DatabaseClient) {
    this.conflictsRepo = new ConflictsRepository(db);
  }

  async createPendingApproval(input: {
    caseId: string;
    targetType: string;
    targetId: string;
    approvalType: string;
    requestId?: string | null;
  }): Promise<ApprovalRecord> {
    const openCount = await this.conflictsRepo.countOpenConflicts(input.caseId);
    if (openCount > 0) {
      throw new ConflictError('Cannot request PRD approval while stakeholder conflicts remain open');
    }

    const created = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(approvals)
        .values({
          caseId: input.caseId,
          approvalType: input.approvalType,
          targetType: input.targetType,
          targetId: input.targetId,
          status: 'pending',
          requestedBy: 'agent',
        })
        .returning();

      if (!row) throw new Error('Failed to create approval');

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: null,
        actorRole: 'agent',
        eventType: 'approval.requested',
        entityType: 'approval',
        entityId: row.id,
        payload: { targetType: input.targetType, targetId: input.targetId },
        requestId: input.requestId ?? null,
      });
      return row;
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return mapApprovalRow(created);
  }

  async decideApproval(input: {
    caseId: string;
    approvalId: string;
    action: ApprovalAction;
    comment: string;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }): Promise<ApprovalRecord> {
    if (input.action === 'approve') {
      const openCount = await this.conflictsRepo.countOpenConflicts(input.caseId);
      if (openCount > 0) {
        throw new ConflictError('Unresolved stakeholder conflicts block PRD approval');
      }
    }

    const updated = await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(approvals)
        .where(and(eq(approvals.id, input.approvalId), eq(approvals.caseId, input.caseId)))
        .limit(1);

      if (!existing) throw new NotFoundError('Approval record not found');

      const nextStatus = input.action === 'approve' ? 'approved' : 'rejected';
      const [row] = await tx
        .update(approvals)
        .set({
          status: nextStatus,
          decidedBy: input.actorId,
          comment: input.comment,
          decidedAt: new Date(),
        })
        .where(eq(approvals.id, input.approvalId))
        .returning();

      if (!row) throw new Error('Failed to update approval');

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: input.actorId,
        actorRole: input.actorRole,
        eventType: `approval.${input.action}`,
        entityType: 'approval',
        entityId: row.id,
        payload: { comment: input.comment },
        requestId: input.requestId ?? null,
      });

      return row;
    });

    if (input.action === 'approve' && updated.targetType === 'prd_version') {
      const [prd] = await this.db
        .select()
        .from(prdVersions)
        .where(eq(prdVersions.id, updated.targetId))
        .limit(1);
      if (prd) {
        const knowledgeRepo = new KnowledgeRepository(this.db);
        await knowledgeRepo.upsertItem({
          sourceType: 'prd',
          sourceId: prd.id,
          source: `prd:${input.caseId}:v${prd.version}`,
          title: prd.title,
          content: prd.contentMd,
          isApproved: true,
        });
      }
    }

    await notifyCaseUpdated(this.db, input.caseId);
    return mapApprovalRow(updated);
  }

  async listApprovals(caseId: string): Promise<ApprovalRecord[]> {
    const rows = await this.db
      .select()
      .from(approvals)
      .where(eq(approvals.caseId, caseId))
      .orderBy(asc(approvals.createdAt));

    return rows.map(mapApprovalRow);
  }
}
