import {
  pmSpecifyModelOutputSchema,
  type CaseFileSummary,
  type PrdVersionRecord,
} from '@resolveai/shared';
import { formatUntrustedToolOutput } from '../gateway/redactor.js';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import { PM_SPECIFY_SYSTEM_PROMPT } from '../prompts/pm.prompt.js';
import type { CaseAgentRuntime } from './runtime.js';

export interface PmSpecifyOutcome {
  prdVersion: PrdVersionRecord;
  hasOpenConflicts: boolean;
  approvalId: string | null;
}

export async function runPmSpecifyNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    requestId?: string | null;
  },
): Promise<PmSpecifyOutcome> {
  if (!runtime.persistence.savePrdVersion) {
    throw new Error('savePrdVersion persistence adapter is required for PM specify node');
  }

  const capabilityContext: string[] = [];
  if (runtime.gateway) {
    for (const toolCall of [
      { toolName: 'search_docs', rawInput: { query: '*' } },
      { toolName: 'read_config', rawInput: { fileName: 'reporting-rules.json' } },
    ]) {
      const res = await runtime.gateway.execute({
        caseId: input.caseId,
        actorRole: 'agent',
        toolName: toolCall.toolName,
        rawInput: toolCall.rawInput,
        requestId: input.requestId,
      });
      if (res.decision === 'allow' && res.output) {
        capabilityContext.push(formatUntrustedToolOutput(toolCall.toolName, res.output));
      }
    }
  }

  const knowledgeHits = runtime.persistence.searchKnowledge
    ? await runtime.persistence.searchKnowledge(`${input.caseFile.title} ${input.caseFile.description}`, 5)
    : null;
  const knowledgeContext = knowledgeHits
    ? [
        ...knowledgeHits.hits.map((h) => `[${h.sourceType}:${h.sourceDate}] ${h.title}: ${h.content}`),
        ...(knowledgeHits.unresolvedConflicts.length > 0
          ? [`UNRESOLVED_KNOWLEDGE_CONFLICTS: ${knowledgeHits.unresolvedConflicts.map((c) => c.title).join('; ')}`]
          : []),
      ]
    : [];

  const userPrompt = [
    buildBoundedCaseFilePrompt(input.caseFile),
    ...capabilityContext,
    ...knowledgeContext,
  ].join('\n\n');
  const llmRes = await runtime.llm.generateStructured({
    tier: 'strong',
    systemPrompt: PM_SPECIFY_SYSTEM_PROMPT,
    userPrompt,
    schema: pmSpecifyModelOutputSchema,
    caseId: input.caseId,
  });

  // Enforce in code: at least one non-AI alternative must always be considered.
  const alternatives = llmRes.data.prd.alternatives.some((a) => !a.isAi)
    ? llmRes.data.prd.alternatives
    : [
        ...llmRes.data.prd.alternatives,
        {
          title: 'Manual Workflow & Structured Template Improvement (Non-AI)',
          description: 'Improve existing forms, presets, and documentation before adding AI complexity.',
          isAi: false,
          tradeOffs: 'Lowest cost and deterministic behavior; may leave free-text tasks manual.',
        },
      ];

  const prdVersion = await runtime.persistence.savePrdVersion({
    caseId: input.caseId,
    prd: {
      ...llmRes.data.prd,
      alternatives,
    },
    requestId: input.requestId,
  });

  if (llmRes.data.conflicts.length > 0) {
    await runtime.persistence.recordConflicts?.(
      input.caseId,
      llmRes.data.conflicts,
      input.requestId,
    );
  }

  const openConflicts = (await runtime.persistence.countOpenConflicts?.(input.caseId)) ?? 0;
  if (openConflicts > 0) {
    await runtime.persistence.appendAgentMessage?.({
      caseId: input.caseId,
      content: `${llmRes.data.summaryReply} (${openConflicts} open stakeholder conflict(s) block approval until resolved by the decision owner.)`,
      requestId: input.requestId,
    });
    return {
      prdVersion,
      hasOpenConflicts: true,
      approvalId: null,
    };
  }

  const approval = await runtime.persistence.createPendingApproval?.({
    caseId: input.caseId,
    targetType: 'prd_version',
    targetId: prdVersion.id,
    approvalType: 'prd_approval',
    requestId: input.requestId,
  });

  await runtime.persistence.appendAgentMessage?.({
    caseId: input.caseId,
    content: `${llmRes.data.summaryReply} PRD v${prdVersion.version} is ready for stakeholder approval.`,
    requestId: input.requestId,
  });

  if (input.caseFile.state === 'specifying') {
    await runtime.persistence.transitionCaseState({
      caseId: input.caseId,
      toState: 'awaiting_approval',
      reason: `PRD v${prdVersion.version} submitted for approval`,
      requestId: input.requestId,
    });
  }

  return {
    prdVersion,
    hasOpenConflicts: false,
    approvalId: approval?.id ?? null,
  };
}
