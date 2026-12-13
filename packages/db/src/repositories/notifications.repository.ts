import { desc, eq, or } from 'drizzle-orm';
import type { InAppNotificationRecord } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { notifications } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

function mapNotificationRow(
  r: typeof notifications.$inferSelect,
): InAppNotificationRecord {
  return {
    id: r.id,
    caseId: r.caseId,
    userId: r.userId,
    targetRole: r.targetRole,
    notificationType: r.notificationType,
    title: r.title,
    body: r.body,
    isRead: Boolean(r.readAt),
    createdAt: r.createdAt.toISOString(),
  };
}

export class NotificationsRepository {
  constructor(private readonly db: DatabaseClient) {}

  async createIfAbsent(input: {
    caseId: string;
    userId?: string | null;
    targetRole: string;
    notificationType: string;
    title: string;
    body: string;
    idempotencyKey: string;
  }): Promise<{ created: boolean; record: InAppNotificationRecord | null }> {
    const inserted = await this.db
      .insert(notifications)
      .values({
        caseId: input.caseId,
        userId: input.userId ?? null,
        targetRole: input.targetRole,
        notificationType: input.notificationType,
        title: input.title,
        body: input.body,
        idempotencyKey: input.idempotencyKey,
      })
      .onConflictDoNothing({ target: notifications.idempotencyKey })
      .returning();

    if (inserted[0]) {
      await notifyCaseUpdated(this.db, input.caseId);
      return { created: true, record: mapNotificationRow(inserted[0]) };
    }
    return { created: false, record: null };
  }

  async listForCase(caseId: string): Promise<InAppNotificationRecord[]> {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(eq(notifications.caseId, caseId))
      .orderBy(desc(notifications.createdAt));
    return rows.map(mapNotificationRow);
  }

  async listForUserOrRole(userId: string, role: string): Promise<InAppNotificationRecord[]> {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(or(eq(notifications.userId, userId), eq(notifications.targetRole, role)))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    return rows.map(mapNotificationRow);
  }

  async markRead(notificationId: string): Promise<void> {
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(eq(notifications.id, notificationId));
  }
}
