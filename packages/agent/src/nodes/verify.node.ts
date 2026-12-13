import {
  verificationReportModelOutputSchema,
  type CaseFileSummary,
  type VerificationReportModelOutput,
} from '@resolveai/shared';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import { DELIVERY_VERIFIER_SYSTEM_PROMPT } from '../prompts/ownership.prompt.js';
import type { CaseAgentRuntime } from './runtime.js';

/**
 * Evaluates delivered artifacts against the original problem statement and PRD
 * acceptance criteria, moves case to `verifying`, and sends a confirmation
 * request + in-app notification to the requester.
 */
export async function runVerifyNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    requestId?: string | null;
  },
): Promise<VerificationReportModelOutput> {
  if (input.caseFile.state === 'in_delivery' || input.caseFile.state === 'investigating') {
    await runtime.persistence.transitionCaseState({
      caseId: input.caseId,
      toState: 'verifying',
      reason: 'Delivery verification started against original problem and acceptance criteria.',
      requestId: input.requestId,
    });
  }

  const tickets = runtime.persistence.listTicketsForCase
    ? await runtime.persistence.listTicketsForCase(input.caseId)
    : [];
  const prdVersions = runtime.persistence.listPrdVersionsForCase
    ? await runtime.persistence.listPrdVersionsForCase(input.caseId)
    : [];

  const userPrompt = [
    buildBoundedCaseFilePrompt(input.caseFile),
    `DELIVERY_TICKETS:\n${JSON.stringify(tickets)}`,
    `LATEST_PRD:\n${JSON.stringify(prdVersions.at(-1) ?? null)}`,
  ].join('\n\n');

  const response = await runtime.llm.generateStructured({
    tier: 'small',
    systemPrompt: DELIVERY_VERIFIER_SYSTEM_PROMPT,
    userPrompt,
    schema: verificationReportModelOutputSchema,
    caseId: input.caseId,
  });

  const report = response.data;
  await runtime.persistence.appendAgentMessage?.({
    caseId: input.caseId,
    content: [
      `Verification check: ${report.summary}`,
      report.passedCriteria.length > 0 ? `Passed: ${report.passedCriteria.join('; ')}` : '',
      report.failedCriteria.length > 0 ? `Gaps: ${report.failedCriteria.join('; ')}` : '',
      report.requesterPrompt,
    ]
      .filter(Boolean)
      .join('\n'),
    requestId: input.requestId,
  });

  await runtime.persistence.createFollowUp?.({
    caseId: input.caseId,
    followUpType: 'verification_request',
    idempotencyKey: `verification_request:${input.caseId}:${prdVersions.at(-1)?.version ?? tickets.length}`,
    targetRole: 'requester',
    prompt: report.requesterPrompt,
  });

  await runtime.persistence.sendNotification?.({
    caseId: input.caseId,
    targetRole: 'requester',
    notificationType: 'verification_request',
    title: 'Please confirm delivery verification',
    body: report.requesterPrompt,
    idempotencyKey: `notif:verify_req:${input.caseId}:${prdVersions.at(-1)?.version ?? tickets.length}`,
  });

  return report;
}
