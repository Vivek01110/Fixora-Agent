import { sql } from 'drizzle-orm';
import {
  caseClassificationSchema,
  NotFoundError,
  type CaseClassification,
  type CaseDetailResponse,
  type CaseFileSummary,
  type ClassificationRecord,
} from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import type {
  auditEvents,
  caseFacts,
  classifications,
  decisions,
  evidence,
  messages,
} from '../schema/index.js';
import type { CaseDetailBundle, RawBundleRow } from './case-detail-bundle.types.js';
import { buildTimelineFromRows } from './case-timeline.repository.js';

export type { CaseDetailBundle } from './case-detail-bundle.types.js';

export function normalizeClassification(value: string): CaseClassification {
  const parsed = caseClassificationSchema.safeParse(value);
  return parsed.success ? parsed.data : 'bug';
}

export function readSuggestions(meta: Record<string, unknown> | null | undefined): string[] {
  return meta && Array.isArray(meta.suggestedReplies)
    ? meta.suggestedReplies.filter((v): v is string => typeof v === 'string')
    : [];
}

const toIso = (value: string): string => new Date(value).toISOString();
const asArray = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** Fetches case file, timeline, messages, and classifications in a single Postgres roundtrip. */
export async function querySingleRoundtripBundle(
  db: DatabaseClient,
  caseId: string,
  recentMessageLimit = 6,
): Promise<CaseDetailBundle> {
  const result = await db.execute(sql`
    SELECT
      c.id,
      c.title,
      c.description,
      c.state,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, fact_key, value, source, confidence, created_at FROM case_facts WHERE case_id = c.id) t), '[]'::json) AS facts,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, question, status, answer, created_at FROM open_questions WHERE case_id = c.id) t), '[]'::json) AS questions,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, statement, status, confidence, created_at FROM hypotheses WHERE case_id = c.id) t), '[]'::json) AS hypotheses,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, decision_type, title, summary, supersedes_id, created_at FROM decisions WHERE case_id = c.id) t), '[]'::json) AS decisions,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, source_type, source_ref, title, summary, collected_by, created_at FROM evidence WHERE case_id = c.id) t), '[]'::json) AS evidence,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, sender_role, content, metadata, created_at FROM messages WHERE case_id = c.id) t), '[]'::json) AS messages,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, category, rationale, evidence_ids, confidence, what_would_change, is_current, supersedes_id, created_by, created_at FROM classifications WHERE case_id = c.id) t), '[]'::json) AS classifications,
      COALESCE((SELECT json_agg(row_to_json(t) ORDER BY t.created_at ASC)
        FROM (SELECT id, actor_role, event_type, entity_type, entity_id, from_state, to_state, payload, created_at FROM audit_events WHERE case_id = c.id) t), '[]'::json) AS audit_events
    FROM cases c
    WHERE c.id = ${caseId}::uuid
    LIMIT 1
  `);

  const row = result.rows[0] as unknown as RawBundleRow | undefined;
  if (!row) {
    throw new NotFoundError('Case not found');
  }

  const factList = asArray<RawBundleRow['facts'][number]>(row.facts);
  const questionList = asArray<RawBundleRow['questions'][number]>(row.questions);
  const hypList = asArray<RawBundleRow['hypotheses'][number]>(row.hypotheses);
  const decList = asArray<RawBundleRow['decisions'][number]>(row.decisions);
  const evList = asArray<RawBundleRow['evidence'][number]>(row.evidence);
  const msgList = asArray<RawBundleRow['messages'][number]>(row.messages);
  const classList = asArray<RawBundleRow['classifications'][number]>(row.classifications);
  const auditList = asArray<RawBundleRow['audit_events'][number]>(row.audit_events);

  const mappedMessages: CaseDetailResponse['messages'] = msgList.map((m) => ({
    id: m.id,
    senderRole: m.sender_role,
    content: m.content,
    suggestedReplies: readSuggestions(m.metadata),
    createdAt: toIso(m.created_at),
  }));

  const mappedClassifications: ClassificationRecord[] = [...classList].reverse().map((c) => ({
    id: c.id,
    category: normalizeClassification(c.category),
    rationale: c.rationale,
    evidenceIds: asArray<string>(c.evidence_ids),
    confidence: c.confidence,
    whatWouldChangeDecision: c.what_would_change,
    isCurrent: c.is_current,
    supersedesId: c.supersedes_id,
    createdBy: c.created_by,
    createdAt: toIso(c.created_at),
  }));

  const caseFile: CaseFileSummary = {
    caseId: row.id,
    title: row.title,
    description: row.description,
    state: row.state,
    facts: factList.map((f) => ({
      id: f.id, factKey: f.fact_key, value: f.value, source: f.source, confidence: f.confidence,
    })),
    openQuestions: questionList.map((q) => ({
      id: q.id, question: q.question, status: q.status, answer: q.answer,
    })),
    hypotheses: hypList.map((h) => ({
      id: h.id, statement: h.statement, status: h.status, confidence: h.confidence,
    })),
    decisions: decList.slice(-10).map((d) => ({
      id: d.id, decisionType: d.decision_type, title: d.title, summary: d.summary,
      supersedesId: d.supersedes_id, createdAt: toIso(d.created_at),
    })),
    evidence: evList.map((e) => ({
      id: e.id, sourceType: e.source_type, sourceRef: e.source_ref, title: e.title, summary: e.summary,
    })),
    recentMessages: mappedMessages.slice(-recentMessageLimit),
    totalMessageCount: mappedMessages.length,
  };

  const timeline = buildTimelineFromRows({
    msgRows: msgList.map((m) => ({
      id: m.id, caseId: row.id, senderId: null, senderRole: m.sender_role,
      content: m.content, metadata: m.metadata ?? {}, createdAt: new Date(m.created_at),
    })) as Array<typeof messages.$inferSelect>,
    auditRows: auditList.map((a) => ({
      id: a.id, caseId: row.id, actorId: null, actorRole: a.actor_role,
      eventType: a.event_type, entityType: a.entity_type, entityId: a.entity_id,
      fromState: a.from_state, toState: a.to_state, payload: a.payload ?? {},
      requestId: null, createdAt: new Date(a.created_at),
    })) as Array<typeof auditEvents.$inferSelect>,
    decisionRows: decList.map((d) => ({
      id: d.id, caseId: row.id, decisionType: d.decision_type, title: d.title, summary: d.summary,
      rationale: '', evidenceIds: [], supersedesId: d.supersedes_id, decidedBy: null,
      createdAt: new Date(d.created_at),
    })) as Array<typeof decisions.$inferSelect>,
    classRows: classList.map((c) => ({
      id: c.id, caseId: row.id, category: c.category, rationale: c.rationale,
      evidenceIds: asArray<string>(c.evidence_ids), confidence: c.confidence,
      whatWouldChange: c.what_would_change, isCurrent: c.is_current, supersedesId: c.supersedes_id,
      createdBy: c.created_by, createdAt: new Date(c.created_at),
    })) as Array<typeof classifications.$inferSelect>,
    factRows: factList.map((f) => ({
      id: f.id, caseId: row.id, factKey: f.fact_key, value: f.value, source: f.source,
      confidence: f.confidence, status: 'active', createdBy: null, createdAt: new Date(f.created_at),
    })) as Array<typeof caseFacts.$inferSelect>,
    evidenceRows: evList.map((e) => ({
      id: e.id, caseId: row.id, sourceType: e.source_type, sourceRef: e.source_ref,
      title: e.title, summary: e.summary, content: '', metadata: {},
      collectedBy: e.collected_by, createdAt: new Date(e.created_at),
    })) as Array<typeof evidence.$inferSelect>,
  });

  return { caseFile, timeline, messages: mappedMessages, classifications: mappedClassifications };
}
