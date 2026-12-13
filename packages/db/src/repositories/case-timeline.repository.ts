import { asc, eq } from 'drizzle-orm';
import type { TimelineItem } from '@resolveai/shared';
import type { DatabaseClient } from '../client.js';
import {
  auditEvents,
  caseFacts,
  classifications,
  decisions,
  evidence,
  messages,
} from '../schema/index.js';

function normalizeTimelineRole(role: string): TimelineItem['actorRole'] {
  if (
    role === 'requester' ||
    role === 'product_manager' ||
    role === 'engineer' ||
    role === 'approver' ||
    role === 'admin' ||
    role === 'system' ||
    role === 'agent'
  ) {
    return role;
  }
  return 'system';
}

/**
 * Loads and merges chronological timeline items across messages, audit events,
 * decisions, classifications, facts, and evidence for a given case.
 */
export interface TimelineSourceRows {
  msgRows: Array<typeof messages.$inferSelect>;
  auditRows: Array<typeof auditEvents.$inferSelect>;
  decisionRows: Array<typeof decisions.$inferSelect>;
  classRows: Array<typeof classifications.$inferSelect>;
  factRows: Array<typeof caseFacts.$inferSelect>;
  evidenceRows: Array<typeof evidence.$inferSelect>;
}

/** Assembles and sorts timeline events from pre-fetched table rows without extra DB queries. */
export function buildTimelineFromRows(rows: TimelineSourceRows): TimelineItem[] {
  const { msgRows, auditRows, decisionRows, classRows, factRows, evidenceRows } = rows;

  const items: TimelineItem[] = [
    ...msgRows.map((m) => ({
      id: m.id,
      kind: 'message' as const,
      title: 'Message',
      summary: m.content,
      actorRole: normalizeTimelineRole(m.senderRole),
      actorName: null,
      createdAt: m.createdAt.toISOString(),
    })),
    ...auditRows.map((a) => ({
      id: a.id,
      kind: 'audit_event' as const,
      title: a.eventType,
      summary:
        a.fromState && a.toState
          ? `Transitioned ${a.fromState} -> ${a.toState}`
          : a.toState
            ? `Initialized in ${a.toState}`
            : a.eventType,
      actorRole: normalizeTimelineRole(a.actorRole),
      actorName: null,
      fromState: a.fromState,
      toState: a.toState,
      metadata: a.payload,
      createdAt: a.createdAt.toISOString(),
    })),
    ...decisionRows.map((d) => ({
      id: d.id,
      kind: 'decision' as const,
      title: d.title,
      summary: d.summary,
      actorRole: 'agent' as const,
      actorName: null,
      createdAt: d.createdAt.toISOString(),
    })),
    ...classRows.map((c) => ({
      id: c.id,
      kind: 'classification' as const,
      title: `Classification: ${c.category}`,
      summary: c.rationale,
      actorRole: normalizeTimelineRole(c.createdBy),
      actorName: null,
      createdAt: c.createdAt.toISOString(),
    })),
    ...factRows.map((f) => ({
      id: f.id,
      kind: 'case_fact' as const,
      title: `Fact: ${f.factKey}`,
      summary: `${f.value} (source: ${f.source})`,
      actorRole: 'agent' as const,
      actorName: null,
      createdAt: f.createdAt.toISOString(),
    })),
    ...evidenceRows.map((e) => ({
      id: e.id,
      kind: 'evidence' as const,
      title: e.title,
      summary: e.summary,
      actorRole: normalizeTimelineRole(e.collectedBy),
      actorName: null,
      createdAt: e.createdAt.toISOString(),
    })),
  ];

  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Loads and merges chronological timeline items across messages, audit events,
 * decisions, classifications, facts, and evidence for a given case.
 */
export async function fetchCaseTimeline(
  db: DatabaseClient,
  caseId: string,
): Promise<TimelineItem[]> {
  const [msgRows, auditRows, decisionRows, classRows, factRows, evidenceRows] = await Promise.all([
    db.select().from(messages).where(eq(messages.caseId, caseId)).orderBy(asc(messages.createdAt)),
    db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.caseId, caseId))
      .orderBy(asc(auditEvents.createdAt)),
    db
      .select()
      .from(decisions)
      .where(eq(decisions.caseId, caseId))
      .orderBy(asc(decisions.createdAt)),
    db
      .select()
      .from(classifications)
      .where(eq(classifications.caseId, caseId))
      .orderBy(asc(classifications.createdAt)),
    db
      .select()
      .from(caseFacts)
      .where(eq(caseFacts.caseId, caseId))
      .orderBy(asc(caseFacts.createdAt)),
    db.select().from(evidence).where(eq(evidence.caseId, caseId)).orderBy(asc(evidence.createdAt)),
  ]);

  return buildTimelineFromRows({
    msgRows,
    auditRows,
    decisionRows,
    classRows,
    factRows,
    evidenceRows,
  });
}
