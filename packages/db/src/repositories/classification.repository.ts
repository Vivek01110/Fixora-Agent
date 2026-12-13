import { and, desc, eq } from 'drizzle-orm';
import type { CaseClassification, UserRole } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { auditEvents, cases, classifications, decisions, feedback } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';
import { KnowledgeRepository } from './knowledge.repository.js';

export interface RecordClassificationInput {
  caseId: string;
  category: CaseClassification;
  rationale: string;
  evidenceIds: string[];
  confidence: number;
  whatWouldChangeDecision: string;
  createdBy: string;
  actorId?: string | null;
  requestId?: string | null;
  overrideFeedback?: {
    userId: string;
    actorRole: UserRole;
    reason: string;
  };
}

/**
 * Persists a new classification version (superseding any current one without overwriting history),
 * records an append-only decision row, stores optional human override feedback, and logs audit.
 */
export async function recordClassificationEntry(
  db: DatabaseClient,
  input: RecordClassificationInput,
): Promise<{ id: string }> {
  const created = await db.transaction(async (tx) => {
    const [priorClass] = await tx
      .select()
      .from(classifications)
      .where(and(eq(classifications.caseId, input.caseId), eq(classifications.isCurrent, true)))
      .orderBy(desc(classifications.createdAt))
      .limit(1);

    if (priorClass) {
      await tx
        .update(classifications)
        .set({ isCurrent: false })
        .where(eq(classifications.id, priorClass.id));
    }

    const [nextClass] = await tx
      .insert(classifications)
      .values({
        caseId: input.caseId,
        category: input.category,
        rationale: input.rationale,
        evidenceIds: input.evidenceIds,
        confidence: input.confidence,
        whatWouldChange: input.whatWouldChangeDecision,
        isCurrent: true,
        supersedesId: priorClass?.id ?? null,
        createdBy: input.createdBy,
      })
      .returning({ id: classifications.id });

    if (!nextClass) {
      throw new Error('Failed to insert classification');
    }

    const [priorDecision] = await tx
      .select()
      .from(decisions)
      .where(eq(decisions.caseId, input.caseId))
      .orderBy(desc(decisions.createdAt))
      .limit(1);

    const [nextDecision] = await tx
      .insert(decisions)
      .values({
        caseId: input.caseId,
        decisionType: input.overrideFeedback ? 'classification_override' : 'classification',
        title: `Classified as ${input.category}`,
        summary: input.rationale,
        rationale: input.whatWouldChangeDecision,
        evidenceIds: input.evidenceIds,
        supersedesId: priorDecision?.id ?? null,
        decidedBy: input.actorId ?? null,
      })
      .returning({ id: decisions.id });

    if (input.overrideFeedback && nextDecision) {
      await tx.insert(feedback).values({
        caseId: input.caseId,
        decisionId: nextDecision.id,
        userId: input.overrideFeedback.userId,
        rating: 1,
        comment: input.overrideFeedback.reason,
        correction: input.category,
      });
    }

    await tx.insert(auditEvents).values({
      caseId: input.caseId,
      actorId: input.actorId ?? null,
      actorRole: input.createdBy,
      eventType: input.overrideFeedback
        ? 'classification.overridden'
        : 'classification.recorded',
      entityType: 'classification',
      entityId: nextClass.id,
      payload: {
        category: input.category,
        confidence: input.confidence,
        supersedesId: priorClass?.id ?? null,
      },
      requestId: input.requestId ?? null,
    });

    return nextClass;
  });

  if (input.overrideFeedback) {
    const [caseRow] = await db.select().from(cases).where(eq(cases.id, input.caseId)).limit(1);
    const knowledgeRepo = new KnowledgeRepository(db);
    await knowledgeRepo.upsertItem({
      sourceType: 'human_correction',
      sourceId: created.id,
      source: `override:${caseRow?.caseNumber ?? input.caseId}`,
      title: `Human override to ${input.category}: ${caseRow?.title ?? input.caseId}`,
      content: `${caseRow?.description ?? ''}\nCorrected label: ${input.category}. Reason: ${input.overrideFeedback.reason}`,
      isApproved: true,
    });
  }

  await notifyCaseUpdated(db, input.caseId);
  return created;
}
