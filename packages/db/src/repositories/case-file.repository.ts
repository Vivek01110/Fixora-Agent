import { asc, desc, eq } from 'drizzle-orm';
import {
  caseClassificationSchema,
  NotFoundError,
  type CaseClassification,
  type CaseFileSummary,
  type ClassificationRecord,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import {
  caseFacts,
  cases,
  classifications,
  decisions,
  evidence,
  hypotheses,
  messages,
  openQuestions,
} from '../schema/index.js';

function normalizeClassification(value: string): CaseClassification {
  const parsed = caseClassificationSchema.safeParse(value);
  return parsed.success ? parsed.data : 'bug';
}

export class CaseFileRepository {
  constructor(private readonly db: DatabaseClient) {}

  async buildCaseFile(caseId: string, recentMessageLimit = 6): Promise<CaseFileSummary> {
    const [caseRow] = await this.db.select().from(cases).where(eq(cases.id, caseId)).limit(1);
    if (!caseRow) {
      throw new NotFoundError('Case not found');
    }

    const [factRows, questionRows, hypothesisRows, decisionRows, evidenceRows, recentDesc, allMsgs] =
      await Promise.all([
        this.db
          .select()
          .from(caseFacts)
          .where(eq(caseFacts.caseId, caseId))
          .orderBy(asc(caseFacts.createdAt)),
        this.db
          .select()
          .from(openQuestions)
          .where(eq(openQuestions.caseId, caseId))
          .orderBy(asc(openQuestions.createdAt)),
        this.db
          .select()
          .from(hypotheses)
          .where(eq(hypotheses.caseId, caseId))
          .orderBy(asc(hypotheses.createdAt)),
        this.db
          .select()
          .from(decisions)
          .where(eq(decisions.caseId, caseId))
          .orderBy(desc(decisions.createdAt))
          .limit(10),
        this.db
          .select()
          .from(evidence)
          .where(eq(evidence.caseId, caseId))
          .orderBy(asc(evidence.createdAt)),
        this.db
          .select()
          .from(messages)
          .where(eq(messages.caseId, caseId))
          .orderBy(desc(messages.createdAt))
          .limit(recentMessageLimit),
        this.db
          .select({ id: messages.id })
          .from(messages)
          .where(eq(messages.caseId, caseId)),
      ]);

    const readSuggestions = (meta: Record<string, unknown>): string[] =>
      Array.isArray(meta.suggestedReplies)
        ? meta.suggestedReplies.filter((v): v is string => typeof v === 'string')
        : [];

    const recentMessages = [...recentDesc].reverse().map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      content: m.content,
      suggestedReplies: readSuggestions(m.metadata),
      createdAt: m.createdAt.toISOString(),
    }));

    return {
      caseId: caseRow.id,
      title: caseRow.title,
      description: caseRow.description,
      state: caseRow.state,
      facts: factRows.map((f) => ({
        id: f.id,
        factKey: f.factKey,
        value: f.value,
        source: f.source,
        confidence: f.confidence,
      })),
      openQuestions: questionRows.map((q) => ({
        id: q.id,
        question: q.question,
        status: q.status,
        answer: q.answer,
      })),
      hypotheses: hypothesisRows.map((h) => ({
        id: h.id,
        statement: h.statement,
        status: h.status,
        confidence: h.confidence,
      })),
      decisions: [...decisionRows].reverse().map((d) => ({
        id: d.id,
        decisionType: d.decisionType,
        title: d.title,
        summary: d.summary,
        supersedesId: d.supersedesId,
        createdAt: d.createdAt.toISOString(),
      })),
      evidence: evidenceRows.map((e) => ({
        id: e.id,
        sourceType: e.sourceType,
        sourceRef: e.sourceRef,
        title: e.title,
        summary: e.summary,
      })),
      recentMessages,
      totalMessageCount: allMsgs.length,
    };
  }

  async listAllMessages(caseId: string) {
    const rows = await this.db
      .select()
      .from(messages)
      .where(eq(messages.caseId, caseId))
      .orderBy(asc(messages.createdAt));

    return rows.map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      content: m.content,
      suggestedReplies: Array.isArray(m.metadata.suggestedReplies)
        ? m.metadata.suggestedReplies.filter((v): v is string => typeof v === 'string')
        : [],
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async listClassifications(caseId: string): Promise<ClassificationRecord[]> {
    const rows = await this.db
      .select()
      .from(classifications)
      .where(eq(classifications.caseId, caseId))
      .orderBy(desc(classifications.createdAt));

    return rows.map((c) => ({
      id: c.id,
      category: normalizeClassification(c.category),
      rationale: c.rationale,
      evidenceIds: c.evidenceIds,
      confidence: c.confidence,
      whatWouldChangeDecision: c.whatWouldChange,
      isCurrent: c.isCurrent,
      supersedesId: c.supersedesId,
      createdBy: c.createdBy,
      createdAt: c.createdAt.toISOString(),
    }));
  }
}
