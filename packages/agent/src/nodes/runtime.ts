import type {
  CaseClassification,
  CaseFileSummary,
  CaseState,
  IntakeModelOutput,
  InvestigationNextAction,
} from '@resolveai/shared';
import type { ToolGateway } from '../gateway/tool-gateway.js';
import type { LlmClient } from '../llm/types.js';
import type { ToolRegistry } from '../tools/registry.js';

export interface AgentPersistenceAdapter {
  buildCaseFile: (caseId: string, recentLimit?: number) => Promise<CaseFileSummary>;
  recordIntakeTurn: (input: {
    caseId: string;
    facts: IntakeModelOutput['extractedFacts'];
    newQuestions: string[];
    agentReply: string;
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
}

export interface CaseAgentRuntime {
  llm: LlmClient;
  persistence: AgentPersistenceAdapter;
  gateway?: ToolGateway;
  registry?: ToolRegistry;
}
