import {
  intakeModelOutputSchema,
  type CaseFileSummary,
  type IntakeModelOutput,
} from '@resolveai/shared';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import { INTAKE_SYSTEM_PROMPT } from '../prompts/intake.prompt.js';
import type { CaseAgentRuntime } from './runtime.js';

function normalizeQuestion(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Filters out candidate questions that repeat previously asked questions or
 * ask about fact keys already stored in the Case File.
 */
export function filterNovelQuestions(
  candidateQuestions: readonly string[],
  caseFile: CaseFileSummary,
  priorThreadQuestions: readonly string[],
): string[] {
  const seen = new Set<string>([
    ...caseFile.openQuestions.map((q) => normalizeQuestion(q.question)),
    ...priorThreadQuestions.map((q) => normalizeQuestion(q)),
  ]);
  const knownFactTokens = caseFile.facts.map((f) => normalizeQuestion(f.factKey.replace(/_/g, ' ')));

  const unique: string[] = [];
  for (const question of candidateQuestions) {
    const normalized = normalizeQuestion(question);
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    const asksKnownFact = knownFactTokens.some(
      (factToken) => factToken.length >= 4 && normalized.includes(factToken),
    );
    if (asksKnownFact) {
      continue;
    }
    seen.add(normalized);
    unique.push(question.trim());
    if (unique.length >= 2) {
      break;
    }
  }
  return unique;
}

export async function runIntakeNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    priorQuestions: readonly string[];
    requestId?: string | null;
  },
): Promise<{ output: IntakeModelOutput; novelQuestions: string[] }> {
  const userPrompt = buildBoundedCaseFilePrompt(input.caseFile);
  const response = await runtime.llm.generateStructured({
    tier: 'small',
    systemPrompt: INTAKE_SYSTEM_PROMPT,
    userPrompt,
    schema: intakeModelOutputSchema,
    caseId: input.caseId,
  });

  const novelQuestions = filterNovelQuestions(
    response.data.questions,
    input.caseFile,
    input.priorQuestions,
  );

  const output: IntakeModelOutput = {
    ...response.data,
    questions: novelQuestions,
  };

  const willTransitionToTriage = input.caseFile.state === 'intake';
  await runtime.persistence.recordIntakeTurn({
    caseId: input.caseId,
    facts: output.extractedFacts,
    newQuestions: novelQuestions,
    suggestedReplies: output.suggestedReplies,
    agentReply: output.agentReply,
    resolveOpenQuestions: output.isSufficient,
    skipNotify: willTransitionToTriage,
    requestId: input.requestId,
  });

  if (willTransitionToTriage) {
    await runtime.persistence.transitionCaseState({
      caseId: input.caseId,
      toState: 'triage',
      reason: 'Agent started intake triage',
      requestId: input.requestId,
    });
  }

  return { output, novelQuestions };
}
