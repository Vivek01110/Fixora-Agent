import { asc, eq } from 'drizzle-orm';
import type { CaseState } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents } from '../schema/index.js';

export interface AppendAuditEventInput {
  caseId?: string | null;
  actorId?: string | null;
  actorRole: string;
  eventType: string;
  entityType: string;
  entityId: string;
  fromState?: CaseState | null;
  toState?: CaseState | null;
  payload?: Record<string, unknown>;
  requestId?: string | null;
}

export type AuditEventRecord = typeof auditEvents.$inferSelect;

/**
 * Append-only repository for `audit_events`.
 * Intentionally provides only insert and query operations; updates and deletes
 * are omitted in code and blocked by PostgreSQL triggers.
 */
export class AuditEventsRepository {
  constructor(private readonly db: DatabaseClient) {}

  async append(input: AppendAuditEventInput): Promise<AuditEventRecord> {
    const [inserted] = await this.db
      .insert(auditEvents)
      .values({
        caseId: input.caseId ?? null,
        actorId: input.actorId ?? null,
        actorRole: input.actorRole,
        eventType: input.eventType,
        entityType: input.entityType,
        entityId: input.entityId,
        fromState: input.fromState ?? null,
        toState: input.toState ?? null,
        payload: input.payload ?? {},
        requestId: input.requestId ?? null,
      })
      .returning();

    if (!inserted) {
      throw new Error('Failed to append audit event');
    }
    return inserted;
  }

  async listByCaseId(caseId: string): Promise<AuditEventRecord[]> {
    return this.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.caseId, caseId))
      .orderBy(asc(auditEvents.createdAt));
  }
}
