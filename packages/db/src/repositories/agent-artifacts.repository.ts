import { eq } from 'drizzle-orm';
import type { DatabaseClient } from '../client.js';
import { auditEvents, caseFacts, evidence, messages, openQuestions } from '../schema/index.js';
import { notifyCaseUpdated } from './case-events.repository.js';
import {
  recordClassificationEntry,
  type RecordClassificationInput,
} from './classification.repository.js';

export type { RecordClassificationInput } from './classification.repository.js';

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
  suggestedReplies?: string[];
  agentReply: string;
  requestId?: string | null;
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
          metadata: {
            questionsCount: input.newQuestions.length,
            suggestedReplies: input.suggestedReplies ?? [],
          },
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
    return recordClassificationEntry(this.db, input);
  }
}
