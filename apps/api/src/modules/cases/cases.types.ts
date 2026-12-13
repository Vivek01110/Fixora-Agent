import type {
  CaseClassification,
  CaseDetailResponse,
  CaseFileSummary,
  CasePriority,
  CaseState,
  CaseSummary,
  ClassificationRecord,
  RunCaseAgentPayload,
  TimelineItem,
  ToolCallRecord,
  UserRole,
} from '@resolveai/shared';

export interface CasesStore {
  createWithAudit: (input: {
    title: string;
    description: string;
    priority: CasePriority;
    requesterId: string;
    requesterRole: UserRole;
    requestId?: string | null;
  }) => Promise<CaseSummary>;
  listVisible: (filter: { requesterId?: string }) => Promise<CaseSummary[]>;
  findById: (caseId: string) => Promise<CaseSummary | null>;
  transitionWithAudit: (input: {
    caseId: string;
    toState: CaseState;
    actorId: string;
    actorRole: UserRole;
    reason?: string;
    requestId?: string | null;
  }) => Promise<CaseSummary>;
  getTimeline: (caseId: string) => Promise<TimelineItem[]>;
}

export interface CaseAgentArtifactsStore {
  buildCaseFile: (caseId: string) => Promise<CaseFileSummary>;
  listAllMessages: (caseId: string) => Promise<CaseDetailResponse['messages']>;
  listClassifications: (caseId: string) => Promise<ClassificationRecord[]>;
  listToolCalls?: (caseId: string) => Promise<ToolCallRecord[]>;
  appendMessage: (input: {
    caseId: string;
    senderId: string;
    senderRole: string;
    content: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  addEvidence: (input: {
    caseId: string;
    sourceType: string;
    sourceRef: string;
    title: string;
    summary: string;
    content: string;
    collectedBy: string;
    actorId: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  recordClassification: (input: {
    caseId: string;
    category: CaseClassification;
    rationale: string;
    evidenceIds: string[];
    confidence: number;
    whatWouldChangeDecision: string;
    createdBy: string;
    actorId: string;
    requestId?: string | null;
    overrideFeedback?: { userId: string; actorRole: UserRole; reason: string };
  }) => Promise<{ id: string }>;
}

export type EnqueueCaseAgentFn = (payload: RunCaseAgentPayload) => Promise<void>;

export function buildEmptyCaseFile(found: CaseSummary): CaseFileSummary {
  return {
    caseId: found.id,
    title: found.title,
    description: found.description,
    state: found.state,
    facts: [],
    openQuestions: [],
    hypotheses: [],
    decisions: [],
    evidence: [],
    recentMessages: [],
    totalMessageCount: 0,
  };
}
