import { and, desc, eq } from 'drizzle-orm';
import {
  assertValidCaseTransition,
  ConflictError,
  NotFoundError,
  type CasePriority,
  type CaseState,
  type CaseSummary,
  type TimelineItem,
  type UserRole,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, cases, messages, users } from '../schema/index.js';
import { fetchCaseTimeline } from './case-timeline.repository.js';

export interface CreateCaseInput {
  title: string;
  description: string;
  priority: CasePriority;
  requesterId: string;
  requesterName?: string;
  requesterRole: UserRole;
  requestId?: string | null;
}

export interface TransitionCaseInput {
  caseId: string;
  toState: CaseState;
  actorId?: string | null;
  actorRole: UserRole;
  reason?: string;
  requestId?: string | null;
}

function generateCaseNumber(): string {
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const stamp = Date.now().toString().slice(-4);
  return `RES-${stamp}${randomSuffix}`;
}

function mapCaseSummary(
  row: typeof cases.$inferSelect,
  requesterName: string,
): CaseSummary {
  return {
    id: row.id,
    caseNumber: row.caseNumber,
    title: row.title,
    description: row.description,
    state: row.state,
    priority: row.priority,
    requesterId: row.requesterId,
    requesterName,
    assigneeId: row.assigneeId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class CasesRepository {
  constructor(private readonly db: DatabaseClient) {}

  async createWithAudit(input: CreateCaseInput): Promise<CaseSummary> {
    return this.db.transaction(async (tx) => {
      let resolvedRequesterName = input.requesterName?.trim();
      if (!resolvedRequesterName) {
        const [requester] = await tx
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(eq(users.id, input.requesterId))
          .limit(1);

        if (!requester) {
          throw new NotFoundError('Requester user not found');
        }
        resolvedRequesterName = requester.name;
      }

      const [created] = await tx
        .insert(cases)
        .values({
          caseNumber: generateCaseNumber(),
          title: input.title,
          description: input.description,
          priority: input.priority,
          state: 'intake',
          requesterId: input.requesterId,
        })
        .returning()
        .catch((error: unknown) => {
          const code = (error as { code?: string })?.code;
          if (code === '23503') {
            throw new NotFoundError('Requester user not found');
          }
          throw error;
        });

      if (!created) {
        throw new Error('Failed to create case');
      }

      await Promise.all([
        tx.insert(messages).values({
          caseId: created.id,
          senderId: input.requesterId,
          senderRole: input.requesterRole,
          content: input.description,
          metadata: { kind: 'initial_intake' },
        }),
        tx.insert(auditEvents).values({
          caseId: created.id,
          actorId: input.requesterId,
          actorRole: input.requesterRole,
          eventType: 'case.created',
          entityType: 'case',
          entityId: created.id,
          fromState: null,
          toState: 'intake',
          payload: { title: created.title, priority: created.priority },
          requestId: input.requestId ?? null,
        }),
      ]);

      return mapCaseSummary(created, resolvedRequesterName);
    });
  }

  async listVisible(filter: { requesterId?: string }): Promise<CaseSummary[]> {
    const baseQuery = this.db
      .select({
        caseRow: cases,
        requesterName: users.name,
      })
      .from(cases)
      .innerJoin(users, eq(cases.requesterId, users.id));

    const rows = filter.requesterId
      ? await baseQuery
          .where(eq(cases.requesterId, filter.requesterId))
          .orderBy(desc(cases.createdAt))
      : await baseQuery.orderBy(desc(cases.createdAt));

    return rows.map((row) => mapCaseSummary(row.caseRow, row.requesterName));
  }

  async findById(caseId: string): Promise<CaseSummary | null> {
    const [row] = await this.db
      .select({
        caseRow: cases,
        requesterName: users.name,
      })
      .from(cases)
      .innerJoin(users, eq(cases.requesterId, users.id))
      .where(eq(cases.id, caseId))
      .limit(1);

    return row ? mapCaseSummary(row.caseRow, row.requesterName) : null;
  }

  async transitionWithAudit(input: TransitionCaseInput): Promise<CaseSummary> {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          caseRow: cases,
          requesterName: users.name,
        })
        .from(cases)
        .innerJoin(users, eq(cases.requesterId, users.id))
        .where(eq(cases.id, input.caseId))
        .limit(1);

      if (!current) {
        throw new NotFoundError('Case not found');
      }

      assertValidCaseTransition(current.caseRow.state, input.toState);

      const [updated] = await tx
        .update(cases)
        .set({
          state: input.toState,
          closedAt: input.toState === 'closed' ? new Date() : current.caseRow.closedAt,
          updatedAt: new Date(),
        })
        .where(and(eq(cases.id, input.caseId), eq(cases.state, current.caseRow.state)))
        .returning();

      if (!updated) {
        throw new ConflictError('Case state changed concurrently; retry transition');
      }

      await tx.insert(auditEvents).values({
        caseId: updated.id,
        actorId: input.actorId ?? current.caseRow.requesterId,
        actorRole: input.actorRole,
        eventType: 'case.state_changed',
        entityType: 'case',
        entityId: updated.id,
        fromState: current.caseRow.state,
        toState: input.toState,
        payload: input.reason ? { reason: input.reason } : {},
        requestId: input.requestId ?? null,
      });

      return mapCaseSummary(updated, current.requesterName);
    });
  }

  async getTimeline(caseId: string): Promise<TimelineItem[]> {
    return fetchCaseTimeline(this.db, caseId);
  }
}
