import {
  classificationModelOutputSchema,
  type CaseClassification,
  type CaseFileSummary,
  type CaseState,
  type ClassificationModelOutput,
} from '@resolveai/shared';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import { CLASSIFY_SYSTEM_PROMPT } from '../prompts/classify.prompt.js';
import type { CaseAgentRuntime } from './runtime.js';

function resolveTargetState(
  currentState: CaseState,
  label: CaseClassification,
): CaseState | null {
  if (currentState !== 'triage') {
    return null;
  }
  if (label === 'bug') return 'investigating';
  if (label === 'new_feature' || label === 'enhancement') return 'specifying';
  return null;
}

export async function runClassifyNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    requestId?: string | null;
  },
): Promise<ClassificationModelOutput> {
  const userPrompt = buildBoundedCaseFilePrompt(input.caseFile);
  const response = await runtime.llm.generateStructured({
    tier: 'small',
    systemPrompt: CLASSIFY_SYSTEM_PROMPT,
    userPrompt,
    schema: classificationModelOutputSchema,
    caseId: input.caseId,
  });

  // Enforce in code: only cite evidence IDs that exist in the Case File.
  const validEvidenceIds = new Set(input.caseFile.evidence.map((e) => e.id));
  const verifiedEvidenceIds = response.data.evidenceIds.filter((id) => validEvidenceIds.has(id));

  const verifiedOutput: ClassificationModelOutput = {
    ...response.data,
    evidenceIds: verifiedEvidenceIds,
  };

  await runtime.persistence.recordClassification({
    caseId: input.caseId,
    category: verifiedOutput.label,
    rationale: verifiedOutput.explanation,
    evidenceIds: verifiedEvidenceIds,
    confidence: verifiedOutput.confidence,
    whatWouldChangeDecision: verifiedOutput.whatWouldChangeDecision,
    createdBy: 'agent',
    requestId: input.requestId,
  });

  const nextState = resolveTargetState(input.caseFile.state, verifiedOutput.label);
  if (nextState) {
    await runtime.persistence.transitionCaseState({
      caseId: input.caseId,
      toState: nextState,
      reason: `Classified as ${verifiedOutput.label}`,
      requestId: input.requestId,
    });
  }

  return verifiedOutput;
}
