import {
  duplicateJudgeModelOutputSchema,
  type CaseFileSummary,
  type DuplicateLinkRecord,
} from '@resolveai/shared';
import { DUPLICATE_JUDGE_SYSTEM_PROMPT } from '../prompts/ownership.prompt.js';
import type { CaseAgentRuntime } from './runtime.js';

export interface DuplicateCheckOutcome {
  isDuplicate: boolean;
  link: DuplicateLinkRecord | null;
  matchingEvidence: string[];
  isRecurrenceAfterClosure: boolean;
  closedMatchCaseNumbers: string[];
  reasoning: string;
}

/**
 * Retrieves candidate historical cases, rejects closed-case recurrences in code
 * (a recurrence after closure is never a duplicate), and asks the model to judge
 * remaining active candidates while honoring prior human unlink corrections.
 */
export async function runDuplicateCheckNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    requestId?: string | null;
  },
): Promise<DuplicateCheckOutcome> {
  if (!runtime.persistence.findDuplicateCandidates) {
    return {
      isDuplicate: false,
      link: null,
      matchingEvidence: [],
      isRecurrenceAfterClosure: false,
      closedMatchCaseNumbers: [],
      reasoning: 'Duplicate candidate lookup not configured.',
    };
  }

  const queryText = `${input.caseFile.title} ${input.caseFile.description}`;
  const candidates = await runtime.persistence.findDuplicateCandidates(input.caseId, queryText);
  const closedMatches = candidates.filter((c) => c.state === 'closed');
  const openCandidates = candidates.filter((c) => c.state !== 'closed');

  if (openCandidates.length === 0) {
    return {
      isDuplicate: false,
      link: null,
      matchingEvidence: [],
      isRecurrenceAfterClosure: closedMatches.length > 0,
      closedMatchCaseNumbers: closedMatches.map((c) => c.caseNumber),
      reasoning:
        closedMatches.length > 0
          ? `Matched closed case(s) ${closedMatches.map((c) => c.caseNumber).join(', ')}; treated as recurrence rather than duplicate.`
          : 'No open candidate cases matched.',
    };
  }

  const knowledgeResult = runtime.persistence.searchKnowledge
    ? await runtime.persistence.searchKnowledge(queryText, 5)
    : null;
  const corrections = knowledgeResult?.hits.filter((h) => h.sourceType === 'human_correction') ?? [];

  const userPrompt = [
    `INCOMING_CASE: ${input.caseFile.title} — ${input.caseFile.description}`,
    `OPEN_CANDIDATES:\n${JSON.stringify(openCandidates)}`,
    corrections.length > 0 ? `HUMAN_CORRECTIONS:\n${JSON.stringify(corrections)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const judged = await runtime.llm.generateStructured({
    tier: 'small',
    systemPrompt: DUPLICATE_JUDGE_SYSTEM_PROMPT,
    userPrompt,
    schema: duplicateJudgeModelOutputSchema,
    caseId: input.caseId,
  });

  const chosenOpen = openCandidates.find((c) => c.caseId === judged.data.canonicalCaseId);
  if (!judged.data.isDuplicate || !chosenOpen || judged.data.confidence < 0.7) {
    return {
      isDuplicate: false,
      link: null,
      matchingEvidence: judged.data.matchingEvidence,
      isRecurrenceAfterClosure: closedMatches.length > 0,
      closedMatchCaseNumbers: closedMatches.map((c) => c.caseNumber),
      reasoning: judged.data.reasoning,
    };
  }

  let link: DuplicateLinkRecord | null = null;
  if (runtime.persistence.linkDuplicate) {
    link = await runtime.persistence.linkDuplicate({
      caseId: input.caseId,
      canonicalCaseId: chosenOpen.caseId,
      matchingEvidence: judged.data.matchingEvidence,
      requestId: input.requestId,
    });
  }

  return {
    isDuplicate: true,
    link,
    matchingEvidence: judged.data.matchingEvidence,
    isRecurrenceAfterClosure: false,
    closedMatchCaseNumbers: closedMatches.map((c) => c.caseNumber),
    reasoning: judged.data.reasoning,
  };
}
