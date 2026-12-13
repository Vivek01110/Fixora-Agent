import { desc, eq, ne } from 'drizzle-orm';
import {
  ConflictError,
  NotFoundError,
  type DuplicateCandidate,
  type DuplicateLinkRecord,
  type UserRole,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, cases, decisions, feedback } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';
import { KnowledgeRepository } from './knowledge.repository.js';

function tokenOverlapScore(a: string, b: string): number {
  const toSet = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2),
    );
  const sa = toSet(a);
  const sb = toSet(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let shared = 0;
  for (const token of sa) {
    if (sb.has(token)) shared += 1;
  }
  return Number((shared / Math.max(sa.size, sb.size)).toFixed(3));
}

export class DuplicatesRepository {
  constructor(private readonly db: DatabaseClient) {}

  async findCandidates(caseId: string, queryText: string): Promise<DuplicateCandidate[]> {
    const others = await this.db
      .select()
      .from(cases)
      .where(ne(cases.id, caseId))
      .orderBy(desc(cases.createdAt))
      .limit(25);

    return others
      .map((c) => ({
        caseId: c.id,
        caseNumber: c.caseNumber,
        title: c.title,
        description: c.description,
        state: c.state,
        closedAt: c.closedAt ? c.closedAt.toISOString() : null,
        similarityScore: tokenOverlapScore(queryText, `${c.title} ${c.description}`),
      }))
      .filter((c) => c.similarityScore > 0.1)
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, 5);
  }

  async linkDuplicate(input: {
    caseId: string;
    canonicalCaseId: string;
    matchingEvidence: string[];
    requestId?: string | null;
  }): Promise<DuplicateLinkRecord> {
    if (input.caseId === input.canonicalCaseId) {
      throw new ConflictError('A case cannot be a duplicate of itself');
    }

    const [canonical] = await this.db
      .select()
      .from(cases)
      .where(eq(cases.id, input.canonicalCaseId))
      .limit(1);

    if (!canonical) throw new NotFoundError('Canonical case not found');
    if (canonical.state === 'closed') {
      throw new ConflictError('A recurrence after closure is not a duplicate');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(cases)
        .set({
          duplicateOfCaseId: canonical.id,
          duplicateMatchEvidence: input.matchingEvidence,
          updatedAt: new Date(),
        })
        .where(eq(cases.id, input.caseId));

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: null,
        actorRole: 'agent',
        eventType: 'case.duplicate_linked',
        entityType: 'case',
        entityId: canonical.id,
        payload: {
          canonicalCaseNumber: canonical.caseNumber,
          matchingEvidence: input.matchingEvidence,
        },
        requestId: input.requestId ?? null,
      });
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return {
      canonicalCaseId: canonical.id,
      canonicalCaseNumber: canonical.caseNumber,
      canonicalTitle: canonical.title,
      matchingEvidence: input.matchingEvidence,
    };
  }

  async getDuplicateLink(caseId: string): Promise<DuplicateLinkRecord | null> {
    const [row] = await this.db.select().from(cases).where(eq(cases.id, caseId)).limit(1);
    if (!row?.duplicateOfCaseId) return null;

    const [canonical] = await this.db
      .select()
      .from(cases)
      .where(eq(cases.id, row.duplicateOfCaseId))
      .limit(1);
    if (!canonical) return null;

    return {
      canonicalCaseId: canonical.id,
      canonicalCaseNumber: canonical.caseNumber,
      canonicalTitle: canonical.title,
      matchingEvidence: row.duplicateMatchEvidence,
    };
  }

  async unlinkDuplicate(input: {
    caseId: string;
    actorId: string;
    actorRole: UserRole;
    reason: string;
    requestId?: string | null;
  }): Promise<void> {
    const [current] = await this.db.select().from(cases).where(eq(cases.id, input.caseId)).limit(1);
    if (!current) throw new NotFoundError('Case not found');
    if (!current.duplicateOfCaseId) {
      throw new ConflictError('Case is not currently linked as a duplicate');
    }

    const priorCanonicalId = current.duplicateOfCaseId;
    await this.db.transaction(async (tx) => {
      await tx
        .update(cases)
        .set({
          duplicateOfCaseId: null,
          duplicateMatchEvidence: [],
          updatedAt: new Date(),
        })
        .where(eq(cases.id, input.caseId));

      const [decisionRow] = await tx
        .insert(decisions)
        .values({
          caseId: input.caseId,
          decisionType: 'duplicate_unlinked',
          title: 'Unlinked false-positive duplicate',
          summary: input.reason,
          rationale: `Human correction unlinked duplicate pointer from ${priorCanonicalId}`,
          evidenceIds: [],
          decidedBy: input.actorId,
        })
        .returning({ id: decisions.id });

      await tx.insert(feedback).values({
        caseId: input.caseId,
        decisionId: decisionRow?.id ?? null,
        userId: input.actorId,
        rating: 1,
        comment: input.reason,
        correction: 'not_duplicate',
      });

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: input.actorId,
        actorRole: input.actorRole,
        eventType: 'case.duplicate_unlinked',
        entityType: 'case',
        entityId: priorCanonicalId,
        payload: { reason: input.reason },
        requestId: input.requestId ?? null,
      });
    });

    const knowledgeRepo = new KnowledgeRepository(this.db);
    await knowledgeRepo.upsertItem({
      sourceType: 'human_correction',
      sourceId: input.caseId,
      source: `human_unlink:${current.caseNumber}`,
      title: `Not duplicate: ${current.title}`,
      content: `${current.title} (${current.description}) is distinct from ${priorCanonicalId}. Correction: ${input.reason}`,
      isApproved: true,
    });

    await notifyCaseUpdated(this.db, input.caseId);
  }
}
