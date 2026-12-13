import { asc, count, eq } from 'drizzle-orm';
import type { ToolCallRecord, ToolPolicyDecision } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, toolCalls } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

export interface RecordToolCallInput {
  caseId: string;
  actorId?: string | null;
  actorRole: string;
  toolName: string;
  policyDecision: ToolPolicyDecision;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  status: string;
  error?: string | null;
  durationMs?: number | null;
  requestId?: string | null;
}

export class ToolCallsRepository {
  constructor(private readonly db: DatabaseClient) {}

  async recordToolCall(entry: RecordToolCallInput): Promise<{ id: string }> {
    const inserted = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(toolCalls)
        .values({
          caseId: entry.caseId,
          actorId: entry.actorId ?? null,
          toolName: entry.toolName,
          policyDecision: entry.policyDecision,
          input: entry.input,
          output: entry.output,
          status: entry.status,
          error: entry.error ?? null,
          durationMs: entry.durationMs ?? null,
        })
        .returning({ id: toolCalls.id });

      if (!row) {
        throw new Error('Failed to insert tool_calls record');
      }

      await tx.insert(auditEvents).values({
        caseId: entry.caseId,
        actorId: entry.actorId ?? null,
        actorRole: entry.actorRole,
        eventType: `tool.${entry.policyDecision}`,
        entityType: 'tool_call',
        entityId: row.id,
        payload: {
          toolName: entry.toolName,
          policyDecision: entry.policyDecision,
          status: entry.status,
          durationMs: entry.durationMs ?? null,
        },
        requestId: entry.requestId ?? null,
      });

      return row;
    });

    await notifyCaseUpdated(this.db, entry.caseId);
    return inserted;
  }

  async listByCaseId(caseId: string): Promise<ToolCallRecord[]> {
    const rows = await this.db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.caseId, caseId))
      .orderBy(asc(toolCalls.createdAt));

    return rows.map((r) => ({
      id: r.id,
      toolName: r.toolName,
      policyDecision: r.policyDecision,
      input: r.input,
      output: r.output,
      status: r.status,
      error: r.error,
      durationMs: r.durationMs,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async countByCaseId(caseId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(toolCalls)
      .where(eq(toolCalls.caseId, caseId));
    return Number(row?.total ?? 0);
  }
}
