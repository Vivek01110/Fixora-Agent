import {
  investigationConclusionModelOutputSchema,
  investigationPlanModelOutputSchema,
  type CaseFileSummary,
  type CaseState,
  type InvestigationConclusionModelOutput,
  type InvestigationNextAction,
} from '@resolveai/shared';
import { formatUntrustedToolOutput } from '../gateway/redactor.js';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import {
  INVESTIGATE_CONCLUDE_SYSTEM_PROMPT,
  INVESTIGATE_PLAN_SYSTEM_PROMPT,
} from '../prompts/investigate.prompt.js';
import type { CaseAgentRuntime } from './runtime.js';

function mapNextActionToState(currentState: CaseState, nextAction: InvestigationNextAction): CaseState | null {
  if (nextAction === 'config_change_request' && (currentState === 'investigating' || currentState === 'triage')) {
    return 'awaiting_approval';
  }
  if (nextAction === 'escalate' && currentState !== 'escalated' && currentState !== 'closed') {
    return 'escalated';
  }
  if (nextAction === 'explain_intended_behavior' && currentState === 'triage') {
    return 'closed';
  }
  return null;
}

function enforceComplianceAndEvidenceGuards(
  conclusion: InvestigationConclusionModelOutput,
  validEvidenceIds: Set<string>,
  hasTimezoneDefectEvidence: boolean,
): InvestigationConclusionModelOutput {
  const citedEvidenceIds = conclusion.citedEvidenceIds.filter((id) => validEvidenceIds.has(id));
  let nextAction = conclusion.nextAction;

  if (citedEvidenceIds.length === 0 && nextAction === 'fix') {
    nextAction = 'escalate';
  }

  // Compliance rules are read-only knowledge: never allow a code "fix" to remove them
  // unless a verified UTC/timezone implementation bug was found.
  if (conclusion.complianceRuleDetected && !hasTimezoneDefectEvidence && nextAction === 'fix') {
    nextAction = conclusion.changeRequestSummary ? 'config_change_request' : 'explain_intended_behavior';
  }

  return {
    ...conclusion,
    citedEvidenceIds,
    nextAction,
  };
}

export async function runInvestigateNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    requestId?: string | null;
  },
): Promise<InvestigationConclusionModelOutput> {
  const availableTools = runtime.registry?.listForPrompt() ?? [];
  const planPrompt = [
    buildBoundedCaseFilePrompt(input.caseFile),
    `Available read-only tools: ${JSON.stringify(availableTools)}`,
  ].join('\n\n');

  const planRes = await runtime.llm.generateStructured({
    tier: 'strong',
    systemPrompt: INVESTIGATE_PLAN_SYSTEM_PROMPT,
    userPrompt: planPrompt,
    schema: investigationPlanModelOutputSchema,
    caseId: input.caseId,
  });

  await runtime.persistence.recordHypotheses?.(
    input.caseId,
    planRes.data.hypotheses.map((h) => ({
      statement: h.statement,
      status: 'testing' as const,
      confidence: h.confidence,
    })),
  );

  const untrustedToolOutputs: string[] = [];
  const collectedEvidence: Array<{ id: string; title: string; summary: string; isCompliance: boolean; rawJson: string }> =
    [];

  if (runtime.gateway) {
    for (const req of planRes.data.toolRequests) {
      const result = await runtime.gateway.execute({
        caseId: input.caseId,
        actorRole: 'agent',
        toolName: req.toolName,
        rawInput: req.input,
        requestId: input.requestId,
      });

      if (result.decision === 'allow' && result.status === 'completed' && result.output) {
        untrustedToolOutputs.push(formatUntrustedToolOutput(req.toolName, result.output));
        const rawJson = JSON.stringify(result.output);
        if (runtime.persistence.addEvidence) {
          const stored = await runtime.persistence.addEvidence({
            caseId: input.caseId,
            sourceType: req.toolName,
            sourceRef: JSON.stringify(req.input).slice(0, 120),
            title: `Tool evidence: ${req.toolName}`,
            summary: rawJson.slice(0, 220),
            content: rawJson.slice(0, 4000),
            collectedBy: 'agent',
            requestId: input.requestId,
          });
          collectedEvidence.push({
            id: stored.id,
            title: `Tool evidence: ${req.toolName}`,
            summary: rawJson.slice(0, 220),
            isCompliance: rawJson.includes('"isCompliancePolicy":true'),
            rawJson,
          });
        }
      }
    }
  }

  const validEvidenceIds = new Set<string>([
    ...input.caseFile.evidence.map((e) => e.id),
    ...collectedEvidence.map((e) => e.id),
  ]);

  const concludePrompt = [
    buildBoundedCaseFilePrompt(input.caseFile),
    `Stored evidence IDs available to cite: ${JSON.stringify([...validEvidenceIds])}`,
    ...untrustedToolOutputs,
  ].join('\n\n');

  const concludeRes = await runtime.llm.generateStructured({
    tier: 'strong',
    systemPrompt: INVESTIGATE_CONCLUDE_SYSTEM_PROMPT,
    userPrompt: concludePrompt,
    schema: investigationConclusionModelOutputSchema,
    caseId: input.caseId,
  });

  const hasTimezoneDefectEvidence = collectedEvidence.some(
    (e) => e.rawJson.includes('utc_bug') || e.rawJson.includes('getUTCHours'),
  );
  const safeConclusion = enforceComplianceAndEvidenceGuards(
    concludeRes.data,
    validEvidenceIds,
    hasTimezoneDefectEvidence,
  );

  await runtime.persistence.recordHypotheses?.(
    input.caseId,
    safeConclusion.hypothesisVerdicts.map((hv) => ({
      statement: hv.statement,
      status: hv.status,
      confidence: hv.confidence,
      evidenceIds: safeConclusion.citedEvidenceIds,
    })),
  );

  await runtime.persistence.recordConclusion?.({
    caseId: input.caseId,
    expectedBehavior: safeConclusion.expectedBehavior,
    actualBehavior: safeConclusion.actualBehavior,
    rootCause: safeConclusion.rootCause,
    citedEvidenceIds: safeConclusion.citedEvidenceIds,
    confidence: safeConclusion.confidence,
    nextAction: safeConclusion.nextAction,
    changeRequestSummary: safeConclusion.changeRequestSummary,
    requestId: input.requestId,
  });

  await runtime.persistence.appendAgentMessage?.({
    caseId: input.caseId,
    content: `Investigation concluded (${safeConclusion.nextAction}, confidence ${Math.round(safeConclusion.confidence * 100)}%): ${safeConclusion.rootCause}`,
    requestId: input.requestId,
  });

  if (safeConclusion.faultFilePath || safeConclusion.proposedSolution) {
    await runtime.persistence.saveProposal?.({
      caseId: input.caseId,
      faultFilePath: safeConclusion.faultFilePath ?? null,
      faultSummary: safeConclusion.faultSummary ?? safeConclusion.rootCause,
      proposedSolution: safeConclusion.proposedSolution ?? safeConclusion.rootCause,
      proposedCode: safeConclusion.proposedCode ?? null,
      status: 'proposed',
      actorRole: 'agent',
      requestId: input.requestId,
    });
  }

  const targetState = mapNextActionToState(input.caseFile.state, safeConclusion.nextAction);
  if (targetState) {
    await runtime.persistence.transitionCaseState({
      caseId: input.caseId,
      toState: targetState,
      reason: `Investigation next action: ${safeConclusion.nextAction}`,
      requestId: input.requestId,
    });
  }

  return safeConclusion;
}
