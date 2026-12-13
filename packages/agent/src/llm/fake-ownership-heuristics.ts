import type {
  DuplicateCandidate,
  DuplicateJudgeModelOutput,
  VerificationReportModelOutput,
} from '@resolveai/shared';

function extractJsonArray<T>(prompt: string, marker: string): T[] {
  const start = prompt.indexOf(marker);
  if (start === -1) return [];
  const after = prompt.slice(start + marker.length).trim();
  const end = after.indexOf('\n\n');
  const slice = end === -1 ? after : after.slice(0, end);
  try {
    const parsed: unknown = JSON.parse(slice);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function buildFakeOwnershipResponse(systemPrompt: string, userPrompt: string): string {
  if (systemPrompt.includes('DUPLICATE_JUDGE')) {
    const lower = userPrompt.toLowerCase();
    const candidates = extractJsonArray<DuplicateCandidate>(userPrompt, 'OPEN_CANDIDATES:');
    const wasUnlinked = lower.includes('not duplicate') || lower.includes('not_duplicate');
    const best = candidates.find((c) => c.state !== 'closed' && c.similarityScore >= 0.25);

    if (best && !wasUnlinked) {
      const out: DuplicateJudgeModelOutput = {
        isDuplicate: true,
        canonicalCaseId: best.caseId,
        confidence: Math.min(0.95, Math.max(0.75, Number((best.similarityScore + 0.35).toFixed(2)))),
        matchingEvidence: [
          `Matched open case ${best.caseNumber}: "${best.title}"`,
          `Token overlap score: ${best.similarityScore}`,
        ],
        reasoning: `Open case ${best.caseNumber} shares matching symptoms and subsystem keywords.`,
      };
      return JSON.stringify(out);
    }

    const noDup: DuplicateJudgeModelOutput = {
      isDuplicate: false,
      canonicalCaseId: null,
      confidence: 0.86,
      matchingEvidence: [],
      reasoning: wasUnlinked
        ? 'Human correction explicitly marked similar reports as distinct.'
        : 'No open candidate shares the same active root cause.',
    };
    return JSON.stringify(noDup);
  }

  const hasBlocked = /"status"\s*:\s*"blocked"/i.test(userPrompt);
  const out: VerificationReportModelOutput = {
    originalProblemMet: !hasBlocked,
    passedCriteria: hasBlocked
      ? []
      : ['Delivered changes and ticket outcomes match documented acceptance criteria'],
    failedCriteria: hasBlocked ? ['One or more engineering tickets remain blocked'] : [],
    summary: hasBlocked
      ? 'Verification flagged unresolved blockers before requester confirmation.'
      : 'Delivery artifacts and test evidence satisfy the original problem and acceptance criteria.',
    requesterPrompt:
      'Please verify the delivered change against your original issue and either confirm closure or reopen with failure details.',
  };
  return JSON.stringify(out);
}
