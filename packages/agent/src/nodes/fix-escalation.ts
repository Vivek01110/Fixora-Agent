import {
  escalationReportSchema,
  type CaseFileSummary,
  type EscalationReport,
  type InvestigationConclusionModelOutput,
} from '@resolveai/shared';
import type { CaseAgentRuntime } from './runtime.js';

export interface FixNodeOutcome {
  outcome: 'pr_opened' | 'escalated';
  attempts: number;
  branchName: string;
  prNumber?: number;
  prUrl?: string;
  escalationReport?: EscalationReport;
}

export async function escalateFixFailure(
  runtime: CaseAgentRuntime,
  params: {
    caseId: string;
    caseFile: CaseFileSummary;
    investigation?: InvestigationConclusionModelOutput | null;
    steps: string[];
    attemptedDiffs: string[];
    lastTestOutput: string;
    wrongAssumptions: string[];
    attempts: number;
    branchName: string;
    requestId?: string | null;
  },
): Promise<FixNodeOutcome> {
  const report = escalationReportSchema.parse({
    caseId: params.caseId,
    steps: params.steps,
    evidence: params.investigation?.citedEvidenceIds ?? params.caseFile.evidence.map((e) => e.id),
    attemptedDiffs: params.attemptedDiffs,
    testOutput: params.lastTestOutput || 'No test output captured.',
    openQuestions: params.caseFile.openQuestions
      .filter((q) => q.status === 'open')
      .map((q) => q.question),
    wrongAssumptions: params.wrongAssumptions,
  });

  await runtime.persistence.recordEscalationReport?.(report, params.requestId);
  await runtime.persistence.appendAgentMessage?.({
    caseId: params.caseId,
    content: `Autonomous fix failed after ${params.attempts} attempt(s) and has been escalated for human engineering review.`,
    requestId: params.requestId,
  });

  if (params.caseFile.state !== 'escalated' && params.caseFile.state !== 'closed') {
    await runtime.persistence.transitionCaseState({
      caseId: params.caseId,
      toState: 'escalated',
      reason: `Fix loop failed after ${params.attempts} attempts`,
      requestId: params.requestId,
    });
  }

  return {
    outcome: 'escalated',
    attempts: params.attempts,
    branchName: params.branchName,
    escalationReport: report,
  };
}
