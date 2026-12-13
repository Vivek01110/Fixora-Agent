import type {
  CaseClassification,
  CaseFileSummary,
  CaseState,
  IntakeModelOutput,
} from '@resolveai/shared';
import type { LlmClient } from '../llm/types.js';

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
}

export interface CaseAgentRuntime {
  llm: LlmClient;
  persistence: AgentPersistenceAdapter;
}
