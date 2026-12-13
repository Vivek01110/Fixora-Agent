import type {
  ApplyProposalEditRequest,
  ApprovalAction,
  ApprovalRecord,
  BugProposalRecord,
  CaseClassification,
  CaseDetailResponse,
  CaseFileSummary,
  CasePriority,
  CaseState,
  CaseSummary,
  ClassificationRecord,
  DuplicateLinkRecord,
  EngineeringTicketRecord,
  FollowUpRecord,
  InAppNotificationRecord,
  PrdVersionRecord,
  RunCaseAgentPayload,
  StakeholderConflictRecord,
  TicketStatus,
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
    requesterName?: string;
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
  fetchCaseDetailBundle?: (caseId: string) => Promise<{
    caseFile: CaseFileSummary;
    timeline: TimelineItem[];
    messages: CaseDetailResponse['messages'];
    classifications: ClassificationRecord[];
  }>;
  listToolCalls?: (caseId: string) => Promise<ToolCallRecord[]>;
  listPrdVersions?: (caseId: string) => Promise<PrdVersionRecord[]>;
  listConflicts?: (caseId: string) => Promise<StakeholderConflictRecord[]>;
  countOpenConflicts?: (caseId: string) => Promise<number>;
  resolveConflict?: (input: {
    caseId: string;
    conflictId: string;
    resolutionOutcome: string;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }) => Promise<void>;
  listApprovals?: (caseId: string) => Promise<ApprovalRecord[]>;
  decideApproval?: (input: {
    caseId: string;
    approvalId: string;
    action: ApprovalAction;
    comment: string;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }) => Promise<ApprovalRecord>;
  listEngineeringTickets?: (caseId: string) => Promise<EngineeringTicketRecord[]>;
  listFollowUps?: (caseId: string) => Promise<FollowUpRecord[]>;
  listNotificationsForCase?: (caseId: string) => Promise<InAppNotificationRecord[]>;
  getDuplicateLink?: (caseId: string) => Promise<DuplicateLinkRecord | null>;
  listProposals?: (caseId: string) => Promise<BugProposalRecord[]>;
  applyProposalEdit?: (input: {
    caseId: string;
    caseTitle: string;
    faultSummary: string;
    payload: ApplyProposalEditRequest;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }) => Promise<BugProposalRecord>;
  updateTicketStatus?: (input: {
    caseId: string;
    ticketId: string;
    status: TicketStatus;
    blockerReason?: string | null;
    assignee?: string | null;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }) => Promise<EngineeringTicketRecord>;
  unlinkDuplicate?: (input: {
    caseId: string;
    actorId: string;
    actorRole: UserRole;
    reason: string;
    requestId?: string | null;
  }) => Promise<void>;
  confirmOrReopenCase?: (input: {
    caseId: string;
    confirmed: boolean;
    comment: string;
    actorId: string;
    actorRole: UserRole;
    requestId?: string | null;
  }) => Promise<CaseSummary>;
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
