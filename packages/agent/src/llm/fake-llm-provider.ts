import type { RawLlmGenerateInput, RawLlmGenerateOutput, RawLlmTransport } from './types.js';
import { buildFakeFixResponse } from './fake-fix-heuristics.js';
import {
  buildFakeInvestigateConclusion,
  buildFakeInvestigatePlan,
} from './fake-investigate-heuristics.js';
import { buildFakeOwnershipResponse } from './fake-ownership-heuristics.js';
import { buildFakePmResponse } from './fake-pm-heuristics.js';

export type FakeLlmHandler = (input: RawLlmGenerateInput) => Promise<string> | string;

/**
 * Deterministic fake LLM provider for tests and offline local execution.
 * Supports scripted responses or intelligent heuristic responses for intake & classification.
 */
export class FakeLlmTransport implements RawLlmTransport {
  private readonly queue: Array<string | FakeLlmHandler> = [];

  enqueueResponse(response: unknown | FakeLlmHandler): void {
    if (typeof response === 'function') {
      this.queue.push(response as FakeLlmHandler);
      return;
    }
    this.queue.push(typeof response === 'string' ? response : JSON.stringify(response));
  }

  async generateJson(input: RawLlmGenerateInput): Promise<RawLlmGenerateOutput> {
    const next = this.queue.shift();
    let rawText: string;

    if (typeof next === 'function') {
      rawText = await next(input);
    } else if (typeof next === 'string') {
      rawText = next;
    } else {
      rawText = buildDefaultHeuristicResponse(input);
    }

    return {
      rawText,
      inputTokens: Math.ceil((input.systemPrompt.length + input.userPrompt.length) / 4),
      outputTokens: Math.ceil(rawText.length / 4),
    };
  }
}

function extractEvidenceIds(prompt: string): string[] {
  const ids: string[] = [];
  const regex = /"id"\s*:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/gi;
  let m: RegExpExecArray | null;
  const evSection = prompt.split('"evidence":')[1] ?? '';
  while ((m = regex.exec(evSection)) !== null) {
    if (m[1]) ids.push(m[1]);
  }
  return ids.slice(0, 3);
}

function buildDefaultHeuristicResponse(input: RawLlmGenerateInput): string {
  if (
    input.systemPrompt.includes('DUPLICATE_JUDGE') ||
    input.systemPrompt.includes('DELIVERY_VERIFIER')
  ) {
    return buildFakeOwnershipResponse(input.systemPrompt, input.userPrompt);
  }
  if (
    input.systemPrompt.includes('PM_SPECIFIER') ||
    input.systemPrompt.includes('PM_TICKET_BREAKDOWN')
  ) {
    return buildFakePmResponse(input.systemPrompt, input.userPrompt);
  }
  if (
    input.systemPrompt.includes('FIX_REGRESSION_TESTER') ||
    input.systemPrompt.includes('FIX_PATCHER') ||
    input.systemPrompt.includes('FIX_REVISER')
  ) {
    return buildFakeFixResponse(input.systemPrompt, input.userPrompt);
  }
  if (input.systemPrompt.includes('INVESTIGATE_PLANNER')) {
    return buildFakeInvestigatePlan(input.userPrompt);
  }
  if (input.systemPrompt.includes('INVESTIGATE_CONCLUDER')) {
    return buildFakeInvestigateConclusion(input.userPrompt);
  }

  const lower = input.userPrompt.toLowerCase().replace(/"createdat"\s*:\s*"[^"]*"/g, '');

  if (input.systemPrompt.includes('INTAKE_ANALYST')) {
    const msgCountMatch = /"totalMessageCount"\s*:\s*(\d+)/.exec(input.userPrompt);
    const totalMessages = Number(msgCountMatch?.[1] ?? 1);
    const hasDetails =
      totalMessages >= 2 ||
      /(\d{4}-\d{2}-\d{2}|ln-\d+|19:\d{2}|7\s*pm|wrap_up|csv|error|expected)/i.test(lower);

    if (!hasDetails) {
      return JSON.stringify({
        inferredIntent: 'User reported a vague operational or product problem lacking scope.',
        missingInformation: ['Specific screen/endpoint affected', 'Expected vs actual output or date'],
        challengedAssumptions: ['Problem statement uses vague wording without concrete reproduction details.'],
        extractedFacts: [],
        questions: [
          'Which specific screen, report, or workflow is affected, and for which date or loan ID?',
          'What behavior did you expect versus what you actually observed?',
        ],
        suggestedReplies: [
          'On the Collection Dashboard for 2026-12-10, total settled INR does not match the finance export.',
          'In Recovery Dialer around 9:30 AM IST, outbound calls are blocked unexpectedly.',
          'After calls on loan LN-1001, CRM wrap_up notes take too long manually.',
        ],
        isSufficient: false,
        agentReply:
          'To investigate accurately, please share: (1) Which specific screen, report, or workflow is affected and for which date/ID? (2) What did you expect versus what actually happened?',
      });
    }

    return JSON.stringify({
      inferredIntent: 'Sufficient problem context provided for initial classification.',
      missingInformation: [],
      challengedAssumptions: [],
      extractedFacts: [
        {
          factKey: 'user_reported_context',
          value: 'Requester supplied concrete scope/date/behavior context',
          source: 'case_messages',
        },
      ],
      questions: [],
      isSufficient: true,
      agentReply: 'Thank you—I have enough context to classify this case and proceed.',
    });
  }

  const evidenceIds = extractEvidenceIds(input.userPrompt);
  const corrMatch = /Corrected label:\s*(bug|new_feature|enhancement|config_or_operational|duplicate)/i.exec(
    input.userPrompt,
  );
  if (corrMatch?.[1]) {
    const correctedLabel = corrMatch[1].toLowerCase();
    return JSON.stringify({
      label: correctedLabel,
      explanation: `Applied prior human correction knowledge item (${correctedLabel}).`,
      evidenceIds,
      confidence: 0.91,
      whatWouldChangeDecision: 'Direct contradictory production telemetry.',
    });
  }

  if (lower.includes('recurrence_after_closure')) {
    return JSON.stringify({
      label: 'bug',
      explanation: 'Previously closed issue recurred; treated as a regression defect rather than duplicate.',
      evidenceIds,
      confidence: 0.9,
      whatWouldChangeDecision: 'Confirmation of an unrelated feature request or intentional policy change.',
    });
  }
  if (lower.includes('compliance') || lower.includes('7 pm') || lower.includes('19:') || lower.includes('policy')) {
    return JSON.stringify({
      label: 'config_or_operational',
      explanation: 'Stored evidence/context indicates an intentional policy or configuration rule.',
      evidenceIds,
      confidence: evidenceIds.length > 0 ? 0.88 : 0.72,
      whatWouldChangeDecision: 'Evidence of UTC-hour comparison blocking valid daytime IST calls.',
    });
  }
  if (lower.includes('productivity') || lower.includes('download') || lower.includes('new feature')) {
    return JSON.stringify({
      label: 'new_feature',
      explanation: 'Request describes a new capability or workflow improvement rather than a defect.',
      evidenceIds,
      confidence: 0.84,
      whatWouldChangeDecision: 'Evidence that an existing shipped feature regressed or broke.',
    });
  }
  if (lower.includes('duplicate')) {
    return JSON.stringify({
      label: 'duplicate',
      explanation: 'Matches an already tracked case with identical root cause.',
      evidenceIds,
      confidence: 0.85,
      whatWouldChangeDecision: 'Evidence of a distinct subsystem or separate root cause.',
    });
  }
  if (lower.includes('enhance') || lower.includes('conflict')) {
    return JSON.stringify({
      label: 'enhancement',
      explanation: 'Modifies or extends existing reporting/workflow behavior.',
      evidenceIds,
      confidence: 0.78,
      whatWouldChangeDecision: 'Evidence of broken invariant or net-new product surface.',
    });
  }

  return JSON.stringify({
    label: 'bug',
    explanation: 'Observed behavior diverges from expected calculation or specification.',
    evidenceIds,
    confidence: evidenceIds.length > 0 ? 0.89 : 0.74,
    whatWouldChangeDecision: 'Evidence showing behavior matches an intentional compliance or business rule.',
  });
}
