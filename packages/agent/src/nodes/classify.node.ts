import {
  classificationModelOutputSchema,
  type CaseClassification,
  type CaseFileSummary,
  type CaseState,
  type ClassificationModelOutput,
} from '@resolveai/shared';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import { CLASSIFY_SYSTEM_PROMPT } from '../prompts/classify.prompt.js';
import { runDuplicateCheckNode } from './duplicate.node.js';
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
  const wasPreviouslyUnlinked = input.caseFile.decisions.some(
    (d) => d.decisionType === 'duplicate_unlinked',
  );
  const query = `${input.caseFile.title} ${input.caseFile.description}`;
  const [dupOutcome, knowledgeResult] = await Promise.all([
    !wasPreviouslyUnlinked ? runDuplicateCheckNode(runtime, input) : Promise.resolve(null),
    runtime.persistence.searchKnowledge
      ? runtime.persistence.searchKnowledge(query, 5)
      : Promise.resolve(null),
  ]);

  if (dupOutcome?.isDuplicate && dupOutcome.link) {
    const dupOutput: ClassificationModelOutput = {
      label: 'duplicate',
      explanation: `Linked as duplicate of ${dupOutcome.link.canonicalCaseNumber} (${dupOutcome.link.canonicalTitle}). Evidence: ${dupOutcome.matchingEvidence.join('; ')}`,
      evidenceIds: input.caseFile.evidence.slice(0, 2).map((e) => e.id),
      confidence: 0.9,
      whatWouldChangeDecision: 'A human unlinks the duplicate pointer or provides distinct root cause evidence.',
    };
    await runtime.persistence.recordClassification({
      caseId: input.caseId,
      category: 'duplicate',
      rationale: dupOutput.explanation,
      evidenceIds: dupOutput.evidenceIds,
      confidence: dupOutput.confidence,
      whatWouldChangeDecision: dupOutput.whatWouldChangeDecision,
      createdBy: 'agent',
      requestId: input.requestId,
    });
    return dupOutput;
  }

  if (knowledgeResult && knowledgeResult.unresolvedConflicts.length > 0) {
    await runtime.persistence.appendAgentMessage?.({
      caseId: input.caseId,
      content: `Surfaced ${knowledgeResult.unresolvedConflicts.length} unresolved knowledge conflict(s) for human review: ${knowledgeResult.unresolvedConflicts.map((c) => c.title).join(', ')}`,
      requestId: input.requestId,
    });
  }

  const corrections = knowledgeResult?.hits.filter((h) => h.sourceType === 'human_correction') ?? [];
  const promptParts = [buildBoundedCaseFilePrompt(input.caseFile)];
  if (dupOutcome?.isRecurrenceAfterClosure) {
    promptParts.push(
      `RECURRENCE_AFTER_CLOSURE: Closed case(s) ${dupOutcome.closedMatchCaseNumbers.join(', ')} matched; recurrence after closure is a regression, NEVER a duplicate.`,
    );
  }
  if (corrections.length > 0) {
    promptParts.push(`KNOWN_HUMAN_CORRECTIONS:\n${corrections.map((c) => `${c.title}: ${c.content}`).join('\n')}`);
  } else if (knowledgeResult && knowledgeResult.hits.length > 0) {
    promptParts.push(`RELEVANT_KNOWLEDGE:\n${knowledgeResult.hits.map((h) => `[${h.sourceType}:${h.source}] ${h.title}: ${h.content}`).join('\n')}`);
  }

  const userPrompt = promptParts.join('\n\n');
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
