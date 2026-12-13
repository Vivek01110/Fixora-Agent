import { asc, eq } from 'drizzle-orm';
import type { DemoClockState, FollowUpRecord, FollowUpType } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { followUps, simulationState } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

const CLOCK_ROW_ID = 'default';

function mapFollowUpRow(r: typeof followUps.$inferSelect): FollowUpRecord {
  return {
    id: r.id,
    caseId: r.caseId,
    followUpType: (r.followUpType as FollowUpType) ?? 'requester_update',
    targetRole: r.targetRole,
    targetUserId: r.targetUserId,
    channel: r.channel,
    prompt: r.prompt,
    status: (r.status as FollowUpRecord['status']) ?? 'pending',
    attemptCount: r.attemptCount,
    maxAttempts: r.maxAttempts,
    dueAt: r.dueAt ? r.dueAt.toISOString() : null,
    escalatedAt: r.escalatedAt ? r.escalatedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  };
}

export class FollowUpsRepository {
  constructor(private readonly db: DatabaseClient) {}

  async getClockState(): Promise<DemoClockState> {
    const [row] = await this.db
      .select()
      .from(simulationState)
      .where(eq(simulationState.id, CLOCK_ROW_ID))
      .limit(1);

    const offsetHours = row?.offsetHours ?? 0;
    const simulatedNow = new Date(Date.now() + offsetHours * 3600_000);
    return { offsetHours, simulatedNow: simulatedNow.toISOString() };
  }

  async advanceClock(hours: number): Promise<DemoClockState> {
    const current = await this.getClockState();
    const nextOffset = current.offsetHours + Math.round(hours);

    await this.db
      .insert(simulationState)
      .values({ id: CLOCK_ROW_ID, offsetHours: nextOffset, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: simulationState.id,
        set: { offsetHours: nextOffset, updatedAt: new Date() },
      });

    return {
      offsetHours: nextOffset,
      simulatedNow: new Date(Date.now() + nextOffset * 3600_000).toISOString(),
    };
  }

  async createIdempotent(input: {
    caseId: string;
    followUpType: FollowUpType;
    idempotencyKey: string;
    targetRole: string;
    targetUserId?: string | null;
    prompt: string;
    dueAt: Date;
    attemptCount?: number;
    maxAttempts?: number;
    metadata?: Record<string, unknown>;
  }): Promise<{ created: boolean; record: FollowUpRecord | null }> {
    const inserted = await this.db
      .insert(followUps)
      .values({
        caseId: input.caseId,
        followUpType: input.followUpType,
        idempotencyKey: input.idempotencyKey,
        targetRole: input.targetRole,
        targetUserId: input.targetUserId ?? null,
        channel: 'in_app',
        prompt: input.prompt,
        status: 'pending',
        attemptCount: input.attemptCount ?? 1,
        maxAttempts: input.maxAttempts ?? 2,
        dueAt: input.dueAt,
        metadata: input.metadata ?? {},
      })
      .onConflictDoNothing({ target: followUps.idempotencyKey })
      .returning();

    if (inserted[0]) {
      await notifyCaseUpdated(this.db, input.caseId);
      return { created: true, record: mapFollowUpRow(inserted[0]) };
    }
    return { created: false, record: null };
  }

  async listForCase(caseId: string): Promise<FollowUpRecord[]> {
    const rows = await this.db
      .select()
      .from(followUps)
      .where(eq(followUps.caseId, caseId))
      .orderBy(asc(followUps.createdAt));
    return rows.map(mapFollowUpRow);
  }
}
