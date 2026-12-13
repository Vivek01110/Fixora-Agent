import type {
  CaseDetailResponse,
  CaseFileSummary,
  CaseState,
  ClassificationRecord,
  TimelineItem,
} from '@resolveai/shared';
import type { hypotheses, openQuestions } from '../schema/index.js';

export interface RawBundleRow {
  id: string;
  title: string;
  description: string;
  state: CaseState;
  facts: Array<{
    id: string;
    fact_key: string;
    value: string;
    source: string;
    confidence: number;
    created_at: string;
  }>;
  questions: Array<{
    id: string;
    question: string;
    status: (typeof openQuestions.$inferSelect)['status'];
    answer: string | null;
  }>;
  hypotheses: Array<{
    id: string;
    statement: string;
    status: (typeof hypotheses.$inferSelect)['status'];
    confidence: number;
  }>;
  decisions: Array<{
    id: string;
    decision_type: string;
    title: string;
    summary: string;
    supersedes_id: string | null;
    created_at: string;
  }>;
  evidence: Array<{
    id: string;
    source_type: string;
    source_ref: string;
    title: string;
    summary: string;
    collected_by: string;
    created_at: string;
  }>;
  messages: Array<{
    id: string;
    sender_role: string;
    content: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }>;
  classifications: Array<{
    id: string;
    category: string;
    rationale: string;
    evidence_ids: string[];
    confidence: number;
    what_would_change: string;
    is_current: boolean;
    supersedes_id: string | null;
    created_by: string;
    created_at: string;
  }>;
  audit_events: Array<{
    id: string;
    actor_role: string;
    event_type: string;
    entity_type: string;
    entity_id: string;
    from_state: CaseState | null;
    to_state: CaseState | null;
    payload: Record<string, unknown>;
    created_at: string;
  }>;
}

export interface CaseDetailBundle {
  caseFile: CaseFileSummary;
  timeline: TimelineItem[];
  messages: CaseDetailResponse['messages'];
  classifications: ClassificationRecord[];
}
