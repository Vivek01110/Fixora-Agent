import { Annotation } from '@langchain/langgraph';
import type {
  ApprovalAction,
  CaseFileSummary,
  ClassificationModelOutput,
  EngineeringTicketRecord,
  IntakeModelOutput,
  InvestigationConclusionModelOutput,
  VerificationReportModelOutput,
} from '@resolveai/shared';
import type { FixNodeOutcome } from '../nodes/fix.node.js';
import type { PmSpecifyOutcome } from '../nodes/pm-specify.node.js';

export type CaseAgentTrigger =
  | 'created'
  | 'message'
  | 'evidence'
  | 'investigate'
  | 'fix'
  | 'specify'
  | 'verify'
  | 'resume';

export interface ApprovalResumePayload {
  approvalId: string;
  action: ApprovalAction;
  comment: string;
  decidedBy: string;
}

export const CaseAgentAnnotation = Annotation.Root({
  caseId: Annotation<string>(),
  trigger: Annotation<CaseAgentTrigger>(),
  requestId: Annotation<string | null>({
    reducer: (_prev, next) => next ?? null,
    default: () => null,
  }),
  caseFile: Annotation<CaseFileSummary | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  askedQuestions: Annotation<string[]>({
    reducer: (prev, next) => Array.from(new Set([...prev, ...next])),
    default: () => [],
  }),
  intakeOutput: Annotation<IntakeModelOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  classificationOutput: Annotation<ClassificationModelOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  investigationOutput: Annotation<InvestigationConclusionModelOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  fixOutput: Annotation<FixNodeOutcome | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  pmOutput: Annotation<PmSpecifyOutcome | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  approvalDecision: Annotation<ApprovalResumePayload | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  ticketsOutput: Annotation<EngineeringTicketRecord[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  verificationOutput: Annotation<VerificationReportModelOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
});

export type CaseAgentGraphState = typeof CaseAgentAnnotation.State;
