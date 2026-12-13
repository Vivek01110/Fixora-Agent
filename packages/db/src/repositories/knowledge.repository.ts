import { eq, sql } from 'drizzle-orm';
import type {
  KnowledgeItemRecord,
  KnowledgeSearchResult,
  KnowledgeSourceType,
  KnowledgeStatus,
  UserRole,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, knowledgeItems } from '../schema/index.js';
import { computeDeterministicEmbedding, formatPgVectorLiteral } from './knowledge-embeddings.js';

function mapKnowledgeRow(r: {
  id: string;
  sourceType: string;
  sourceId: string;
  source: string;
  title: string;
  content: string;
  status: string;
  isApproved: boolean;
  supersedesId: string | null;
  conflictWithId: string | null;
  sourceDate: Date | string;
  score?: number;
}): KnowledgeItemRecord {
  const dateIso =
    r.sourceDate instanceof Date ? r.sourceDate.toISOString() : new Date(r.sourceDate).toISOString();
  return {
    id: r.id,
    sourceType: r.sourceType as KnowledgeSourceType,
    sourceId: r.sourceId,
    source: r.source,
    title: r.title,
    content: r.content,
    status: r.status as KnowledgeStatus,
    isApproved: Boolean(r.isApproved),
    supersedesId: r.supersedesId ?? null,
    conflictWithId: r.conflictWithId ?? null,
    sourceDate: dateIso,
    score: r.score !== undefined ? Number(r.score) : undefined,
  };
}

export class KnowledgeRepository {
  constructor(private readonly db: DatabaseClient) { }

  async upsertItem(input: {
    sourceType: KnowledgeSourceType;
    sourceId: string;
    source: string;
    title: string;
    content: string;
    status?: KnowledgeStatus;
    isApproved?: boolean;
    supersedesId?: string | null;
    conflictWithId?: string | null;
    sourceDate?: Date;
    metadata?: Record<string, unknown>;
  }): Promise<KnowledgeItemRecord> {
    const embedding = computeDeterministicEmbedding(`${input.title}\n${input.content}`);
    const status = input.status ?? 'active';

    const created = await this.db.transaction(async (tx) => {
      if (input.supersedesId) {
        await tx
          .update(knowledgeItems)
          .set({ status: 'superseded', updatedAt: new Date() })
          .where(eq(knowledgeItems.id, input.supersedesId));
      }

      const [row] = await tx
        .insert(knowledgeItems)
        .values({
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          source: input.source,
          title: input.title,
          content: input.content,
          status,
          isApproved: input.isApproved ?? input.sourceType === 'human_correction',
          supersedesId: input.supersedesId ?? null,
          conflictWithId: input.conflictWithId ?? null,
          sourceDate: input.sourceDate ?? new Date(),
          embedding,
          metadata: input.metadata ?? {},
        })
        .returning();

      if (!row) throw new Error('Failed to insert knowledge item');
      return row;
    });

    return mapKnowledgeRow(created);
  }

  async markDisputedPair(itemAId: string, itemBId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(knowledgeItems)
        .set({ status: 'disputed', conflictWithId: itemBId, updatedAt: new Date() })
        .where(eq(knowledgeItems.id, itemAId));
      await tx
        .update(knowledgeItems)
        .set({ status: 'disputed', conflictWithId: itemAId, updatedAt: new Date() })
        .where(eq(knowledgeItems.id, itemBId));
    });
  }

  async resolveConflict(input: {
    winningItemId: string;
    resolutionNote: string;
    actorId: string;
    actorRole: UserRole;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [winner] = await tx
        .select()
        .from(knowledgeItems)
        .where(eq(knowledgeItems.id, input.winningItemId))
        .limit(1);
      if (!winner) throw new Error('Knowledge item not found');

      await tx
        .update(knowledgeItems)
        .set({ status: 'active', isApproved: true, conflictWithId: null, updatedAt: new Date() })
        .where(eq(knowledgeItems.id, winner.id));

      if (winner.conflictWithId) {
        await tx
          .update(knowledgeItems)
          .set({ status: 'superseded', supersedesId: winner.id, updatedAt: new Date() })
          .where(eq(knowledgeItems.id, winner.conflictWithId));
      }

      await tx.insert(auditEvents).values({
        caseId: null,
        actorId: input.actorId,
        actorRole: input.actorRole,
        eventType: 'knowledge.conflict_resolved',
        entityType: 'knowledge_item',
        entityId: winner.id,
        payload: { supersededId: winner.conflictWithId, resolutionNote: input.resolutionNote },
      });
    });
  }

  /**
   * Hybrid retrieval: pgvector cosine similarity + Postgres FTS ts_rank_cd,
   * preferring approved and newer rules while surfacing disputed conflicts separately.
   */
  async searchHybrid(query: string, limit = 8): Promise<KnowledgeSearchResult> {
    const clean = query.trim();
    const qVec = formatPgVectorLiteral(computeDeterministicEmbedding(clean || 'resolveai'));

    const activeRows = await this.db.execute<{
      id: string;
      source_type: string;
      source_id: string;
      source: string;
      title: string;
      content: string;
      status: string;
      is_approved: boolean;
      supersedes_id: string | null;
      conflict_with_id: string | null;
      source_date: Date;
      score: number;
    }>(sql`
      SELECT
        id, source_type, source_id, source, title, content, status,
        is_approved, supersedes_id, conflict_with_id, source_date,
        (
          (
            COALESCE(1 - (embedding <=> ${qVec}::vector), 0) * 0.65 +
            LEAST(1.0, COALESCE(ts_rank_cd(search_vector, plainto_tsquery('english', ${clean})), 0)) * 0.35
          )
          * CASE WHEN is_approved THEN 1.35 ELSE 1.0 END
          * CASE WHEN source_type = 'human_correction' THEN 1.25 ELSE 1.0 END
          * (1.0 / (1.0 + GREATEST(0, EXTRACT(EPOCH FROM (now() - source_date)) / 2592000.0) * 0.1))
        ) AS score
      FROM knowledge_items
      WHERE status = 'active'
      ORDER BY score DESC, source_date DESC
      LIMIT ${limit}
    `);

    const disputedRows = await this.db
      .select()
      .from(knowledgeItems)
      .where(eq(knowledgeItems.status, 'disputed'))
      .limit(10);

    return {
      query: clean,
      hits: activeRows.rows.map((r) =>
        mapKnowledgeRow({
          id: r.id,
          sourceType: r.source_type,
          sourceId: r.source_id,
          source: r.source,
          title: r.title,
          content: r.content,
          status: r.status,
          isApproved: r.is_approved,
          supersedesId: r.supersedes_id,
          conflictWithId: r.conflict_with_id,
          sourceDate: r.source_date,
          score: r.score,
        }),
      ),
      unresolvedConflicts: disputedRows.map((r) => mapKnowledgeRow(r)),
    };
  }
}
