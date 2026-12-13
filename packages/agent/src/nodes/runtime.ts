import type {
  ApprovalRecord,
  BugProposalRecord,
  CaseClassification,
  CaseFileSummary,
  CaseState,
  DetectedConflict,
  DuplicateCandidate,
  DuplicateLinkRecord,
  EngineeringTicketRecord,
  EscalationReport,
  FollowUpType,
  IntakeModelOutput,
  InvestigationNextAction,
  KnowledgeSearchResult,
  PrdStructuredDocument,
  PrdVersionRecord,
} from '@resolveai/shared';
import type { GitHubPrService } from '../fix/github-pr.js';
import type { RunSandboxTestsFn } from '../fix/test-runner.js';
import type { ThrowawayWorkspace } from '../fix/workspace-manager.js';
import type { ToolGateway } from '../gateway/tool-gateway.js';
import type { LlmClient } from '../llm/types.js';
import type { ToolRegistry } from '../tools/registry.js';

export interface FixRunnerConfig {
  sandboxRootPath: string;
  maxAttempts: number;
  runTests: RunSandboxTestsFn;
  githubPr?: GitHubPrService;
  createWorkspace?: (sourceRepoPath: string, caseId: string) => Promise<ThrowawayWorkspace>;
}

export interface AgentPersistenceAdapter {
  buildCaseFile: (caseId: string, recentLimit?: number) => Promise<CaseFileSummary>;
  recordIntakeTurn: (input: {
    caseId: string;
    facts: IntakeModelOutput['extractedFacts'];
    newQuestions: string[];
    suggestedReplies?: string[];
    agentReply: string;
    resolveOpenQuestions?: boolean;
    skipNotify?: boolean;
    requestId?: string | null;
  }) => Promise<void>;
  recordClassification: (input: {
    caseId: string;
    category: CaseClassification;
    rationale: string;
    evidenceIds: string[];
    confidence: number;
    whatWouldChangeDecision: string;
    createdBy: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  transitionCaseState: (input: {
    caseId: string;
    toState: CaseState;
    reason: string;
    requestId?: string | null;
  }) => Promise<void>;
  addEvidence?: (input: {
    caseId: string;
    sourceType: string;
    sourceRef: string;
    title: string;
    summary: string;
    content: string;
    collectedBy: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  recordHypotheses?: (
    caseId: string,
    items: Array<{
      statement: string;
      status: 'proposed' | 'testing' | 'confirmed' | 'rejected';
      confidence: number;
      evidenceIds?: string[];
    }>,
  ) => Promise<void>;
  recordConclusion?: (input: {
    caseId: string;
    expectedBehavior: string;
    actualBehavior: string;
    rootCause: string;
    citedEvidenceIds: string[];
    confidence: number;
    nextAction: InvestigationNextAction;
    changeRequestSummary?: string;
    requestId?: string | null;
  }) => Promise<{ decisionId: string }>;
  appendAgentMessage?: (input: {
    caseId: string;
    content: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  recordTicket?: (input: {
    caseId: string;
    externalId: string;
    externalUrl: string;
    title: string;
    description: string;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  recordEscalationReport?: (report: EscalationReport, requestId?: string | null) => Promise<void>;
  savePrdVersion?: (input: {
    caseId: string;
    prd: PrdStructuredDocument;
    requestId?: string | null;
  }) => Promise<PrdVersionRecord>;
  recordConflicts?: (
    caseId: string,
    items: readonly DetectedConflict[],
    requestId?: string | null,
  ) => Promise<void>;
  countOpenConflicts?: (caseId: string) => Promise<number>;
  createPendingApproval?: (input: {
    caseId: string;
    targetType: string;
    targetId: string;
    approvalType: string;
    requestId?: string | null;
  }) => Promise<ApprovalRecord>;
  createApprovedEngineeringTickets?: (input: {
    caseId: string;
    approvalId: string;
    items: Array<{
      key: string;
      title: string;
      description: string;
      acceptanceCriteria: string[];
      dependsOnKeys: string[];
    }>;
    requestId?: string | null;
  }) => Promise<EngineeringTicketRecord[]>;
  searchKnowledge?: (query: string, limit?: number) => Promise<KnowledgeSearchResult>;
  findDuplicateCandidates?: (caseId: string, queryText: string) => Promise<DuplicateCandidate[]>;
  linkDuplicate?: (input: {
    caseId: string;
    canonicalCaseId: string;
    matchingEvidence: string[];
    requestId?: string | null;
  }) => Promise<DuplicateLinkRecord>;
  listTicketsForCase?: (caseId: string) => Promise<EngineeringTicketRecord[]>;
  listPrdVersionsForCase?: (caseId: string) => Promise<PrdVersionRecord[]>;
  createFollowUp?: (input: {
    caseId: string;
    followUpType: FollowUpType;
    idempotencyKey: string;
    targetRole: string;
    prompt: string;
  }) => Promise<void>;
  sendNotification?: (input: {
    caseId: string;
    targetRole: string;
    notificationType: string;
    title: string;
    body: string;
    idempotencyKey: string;
  }) => Promise<void>;
  saveProposal?: (input: {
    caseId: string;
    faultFilePath?: string | null;
    faultSummary: string;
    proposedSolution: string;
    proposedCode?: string | null;
    unifiedDiff?: string | null;
    riskAssessment?: string | null;
    testOutput?: string | null;
    testsPassed?: boolean;
    status?: BugProposalRecord['status'];
    prNumber?: number | null;
    prUrl?: string | null;
    actorId?: string | null;
    actorRole?: 'agent' | 'engineer' | 'product_manager' | 'admin';
    requestId?: string | null;
  }) => Promise<BugProposalRecord>;
}

export interface CaseAgentRuntime {
  llm: LlmClient;
  persistence: AgentPersistenceAdapter;
  gateway?: ToolGateway;
  registry?: ToolRegistry;
  fixRunner?: FixRunnerConfig;
}
