import {
  ConflictError,
  pmTicketsModelOutputSchema,
  type CaseFileSummary,
  type EngineeringTicketRecord,
} from '@resolveai/shared';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import { PM_TICKETS_SYSTEM_PROMPT } from '../prompts/pm.prompt.js';
import type { CaseAgentRuntime } from './runtime.js';

export async function runPmTicketsNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    approvalId: string;
    prdTitle: string;
    requestId?: string | null;
  },
): Promise<EngineeringTicketRecord[]> {
  if (!runtime.persistence.createApprovedEngineeringTickets) {
    throw new Error('createApprovedEngineeringTickets persistence adapter is required');
  }

  const openConflicts = (await runtime.persistence.countOpenConflicts?.(input.caseId)) ?? 0;
  if (openConflicts > 0) {
    throw new ConflictError('Cannot generate engineering tickets while conflicts remain open');
  }

  const userPrompt = [
    buildBoundedCaseFilePrompt(input.caseFile),
    `Approved PRD Title: ${input.prdTitle}`,
  ].join('\n\n');

  const llmRes = await runtime.llm.generateStructured({
    tier: 'strong',
    systemPrompt: PM_TICKETS_SYSTEM_PROMPT,
    userPrompt,
    schema: pmTicketsModelOutputSchema,
    caseId: input.caseId,
  });

  const created = await runtime.persistence.createApprovedEngineeringTickets({
    caseId: input.caseId,
    approvalId: input.approvalId,
    items: llmRes.data.tickets,
    requestId: input.requestId,
  });

  await runtime.persistence.appendAgentMessage?.({
    caseId: input.caseId,
    content: `PRD approved. Created ${created.length} engineering ticket(s) with acceptance criteria and dependencies.`,
    requestId: input.requestId,
  });

  if (input.caseFile.state === 'awaiting_approval') {
    await runtime.persistence.transitionCaseState({
      caseId: input.caseId,
      toState: 'in_delivery',
      reason: `Created ${created.length} engineering tickets from approved PRD`,
      requestId: input.requestId,
    });
  }

  return created;
}
