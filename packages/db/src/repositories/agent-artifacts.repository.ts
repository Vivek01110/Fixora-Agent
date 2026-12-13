import { and, desc, eq } from 'drizzle-orm';
import type { CaseClassification, UserRole } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import {
  auditEvents,
  caseFacts,
  classifications,
  decisions,
  evidence,
  feedback,
  messages,
  openQuestions,
} from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';

export interface AppendMessageInput {
  caseId: string;
  senderId?: string | null;
  senderRole: string;
  content: string;
  metadata?: Record<string, unknown>;
  requestId?: string | null;
}

export interface RecordIntakeInput {
  caseId: string;
  facts: Array<{ factKey: string; value: string; source: string }>;
  newQuestions: string[];
  agentReply: string;
  requestId?: string | null;
}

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

export class AgentArtifactsRepository {
  constructor(private readonly db: DatabaseClient) {}

  async appendMessage(input: AppendMessageInput): Promise<{ id: string }> {
    const inserted = await this.db.transaction(async (tx) => {
      const [msg] = await tx
        .insert(messages)
        .values({
          caseId: input.caseId,
          senderId: input.senderId ?? null,
          senderRole: input.senderRole,
          content: input.content,
          metadata: input.metadata ?? {},
        })
        .returning({ id: messages.id });

      if (!msg) {
        throw new Error('Failed to append message');
      }

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: input.senderId ?? null,
        actorRole: input.senderRole,
        eventType: 'case.message_posted',
        entityType: 'message',
        entityId: msg.id,
        payload: { length: input.content.length },
        requestId: input.requestId ?? null,
      });

      return msg;
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return inserted;
  }

  async recordIntakeTurn(input: RecordIntakeInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const existingFacts = await tx
        .select({ factKey: caseFacts.factKey })
        .from(caseFacts)
        .where(eq(caseFacts.caseId, input.caseId));
      const knownKeys = new Set(existingFacts.map((f) => f.factKey.toLowerCase()));

      for (const fact of input.facts) {
        if (!knownKeys.has(fact.factKey.toLowerCase())) {
          await tx.insert(caseFacts).values({
            caseId: input.caseId,
            factKey: fact.factKey,
            value: fact.value,
            source: fact.source,
          });
          knownKeys.add(fact.factKey.toLowerCase());
        }
      }

      const existingQuestions = await tx
        .select({ question: openQuestions.question })
        .from(openQuestions)
        .where(eq(openQuestions.caseId, input.caseId));
      const knownQuestions = new Set(
        existingQuestions.map((q) => q.question.trim().toLowerCase()),
      );

      for (const q of input.newQuestions.slice(0, 2)) {
        const normalized = q.trim().toLowerCase();
        if (!knownQuestions.has(normalized)) {
          await tx.insert(openQuestions).values({
            caseId: input.caseId,
            question: q.trim(),
            askedBy: 'agent',
            status: 'open',
          });
          knownQuestions.add(normalized);
        }
      }

      const [reply] = await tx
        .insert(messages)
        .values({
          caseId: input.caseId,
          senderId: null,
          senderRole: 'agent',
          content: input.agentReply,
          metadata: { questionsCount: input.newQuestions.length },
        })
        .returning({ id: messages.id });

      if (reply) {
        await tx.insert(auditEvents).values({
          caseId: input.caseId,
          actorId: null,
          actorRole: 'agent',
          eventType: 'agent.intake_completed',
          entityType: 'message',
          entityId: reply.id,
          payload: { questionsAsked: input.newQuestions.length, factsAdded: input.facts.length },
          requestId: input.requestId ?? null,
        });
      }
    });

    await notifyCaseUpdated(this.db, input.caseId);
  }

  async addEvidence(input: {
    caseId: string;
    sourceType: string;
    sourceRef: string;
    title: string;
    summary: string;
    content: string;
    collectedBy: string;
    actorId?: string | null;
    requestId?: string | null;
  }): Promise<{ id: string }> {
    const inserted = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(evidence)
        .values({
          caseId: input.caseId,
          sourceType: input.sourceType,
          sourceRef: input.sourceRef,
          title: input.title,
          summary: input.summary,
          content: input.content,
          collectedBy: input.collectedBy,
        })
        .returning({ id: evidence.id });

      if (!row) {
        throw new Error('Failed to store evidence');
      }

      await tx.insert(auditEvents).values({
        caseId: input.caseId,
        actorId: input.actorId ?? null,
        actorRole: input.collectedBy,
        eventType: 'case.evidence_added',
        entityType: 'evidence',
        entityId: row.id,
        payload: { sourceType: input.sourceType, title: input.title },
        requestId: input.requestId ?? null,
      });

      return row;
    });

    await notifyCaseUpdated(this.db, input.caseId);
    return inserted;
  }

  async recordClassification(input: RecordClassificationInput): Promise<{ id: string }> {
    const created = await this.db.transaction(async (tx) => {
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

    await notifyCaseUpdated(this.db, input.caseId);
    return created;
  }
}
