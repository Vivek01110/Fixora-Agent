import { asc, desc, eq } from 'drizzle-orm';
import type {
  CaseDetailResponse,
  CaseFileSummary,
  ClassificationRecord,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import { classifications, messages } from '../schema/index.js';
import {
  normalizeClassification,
  querySingleRoundtripBundle,
  readSuggestions,
  type CaseDetailBundle,
} from './case-detail-bundle.repository.js';

export type { CaseDetailBundle } from './case-detail-bundle.repository.js';

export class CaseFileRepository {
  constructor(private readonly db: DatabaseClient) {}

  async buildCaseFile(caseId: string, recentMessageLimit = 6): Promise<CaseFileSummary> {
    const bundle = await querySingleRoundtripBundle(this.db, caseId, recentMessageLimit);
    return bundle.caseFile;
  }

  /** Single-pass fetch for API case detail: executes 1 consolidated Postgres query. */
  async fetchCaseDetailBundle(caseId: string, recentMessageLimit = 6): Promise<CaseDetailBundle> {
    return querySingleRoundtripBundle(this.db, caseId, recentMessageLimit);
  }

  async listAllMessages(caseId: string): Promise<CaseDetailResponse['messages']> {
    const rows = await this.db
      .select()
      .from(messages)
      .where(eq(messages.caseId, caseId))
      .orderBy(asc(messages.createdAt));
    return rows.map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      content: m.content,
      suggestedReplies: readSuggestions(m.metadata),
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
