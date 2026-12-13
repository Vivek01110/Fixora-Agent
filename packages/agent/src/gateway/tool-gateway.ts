import type { StructuredLogger, ToolPolicyDecision } from '@resolveai/shared';
import type { ToolRegistry } from '../tools/registry.js';
import { ToolPolicyDeniedError, type ToolCallerRole } from '../tools/types.js';
import { redactPii } from './redactor.js';

export interface ToolCallLogger {
  recordToolCall: (entry: {
    caseId: string;
    actorId?: string | null;
    actorRole: string;
    toolName: string;
    policyDecision: ToolPolicyDecision;
    input: Record<string, unknown>;
    output: Record<string, unknown> | null;
    status: string;
    error?: string | null;
    durationMs?: number | null;
    requestId?: string | null;
  }) => Promise<{ id: string }>;
  countByCaseId: (caseId: string) => Promise<number>;
}

export interface ToolGatewayOptions {
  registry: ToolRegistry;
  toolCallLogger: ToolCallLogger;
  maxCallsPerCase: number;
  maxTokensPerCase: number;
  getTokensUsedForCase?: (caseId: string) => number;
  logger?: StructuredLogger;
}

export interface GatewayInvokeInput {
  caseId: string;
  actorId?: string | null;
  actorRole: ToolCallerRole;
  toolName: string;
  rawInput: Record<string, unknown>;
  approved?: boolean;
  requestId?: string | null;
}

export interface GatewayInvokeResult {
  decision: ToolPolicyDecision;
  toolCallId: string;
  status: 'completed' | 'denied' | 'approval_required' | 'failed';
  output: Record<string, unknown> | null;
  error?: string;
}

/**
 * Mandatory policy, budget, PII-redaction, and audit chokepoint for all tool calls.
 */
export class ToolGateway {
  constructor(private readonly options: ToolGatewayOptions) {}

  async execute(req: GatewayInvokeInput): Promise<GatewayInvokeResult> {
    const startedAt = performance.now();
    const safeInput = redactPii(req.rawInput) as Record<string, unknown>;
    const tool = this.options.registry.get(req.toolName);

    if (!tool) {
      return this.logAndReturn(req, safeInput, 'deny', 'denied', null, `Unknown tool: ${req.toolName}`, startedAt);
    }

    if (tool.isWriteAction) {
      return this.logAndReturn(
        req,
        safeInput,
        'deny',
        'denied',
        null,
        `Write or merge tool "${tool.name}" is strictly prohibited`,
        startedAt,
      );
    }

    if (!tool.allowedRoles.includes(req.actorRole)) {
      return this.logAndReturn(
        req,
        safeInput,
        'deny',
        'denied',
        null,
        `Role "${req.actorRole}" is not authorized to invoke "${tool.name}"`,
        startedAt,
      );
    }

    const usedCalls = await this.options.toolCallLogger.countByCaseId(req.caseId);
    if (usedCalls >= this.options.maxCallsPerCase) {
      return this.logAndReturn(
        req,
        safeInput,
        'deny',
        'denied',
        null,
        `Per-case tool call budget (${this.options.maxCallsPerCase}) exceeded`,
        startedAt,
      );
    }

    const usedTokens = this.options.getTokensUsedForCase?.(req.caseId) ?? 0;
    if (usedTokens >= this.options.maxTokensPerCase) {
      return this.logAndReturn(
        req,
        safeInput,
        'deny',
        'denied',
        null,
        `Per-case token budget (${this.options.maxTokensPerCase}) exceeded`,
        startedAt,
      );
    }

    if ((tool.requiresApproval || tool.riskLevel === 'high' || tool.riskLevel === 'critical') && !req.approved) {
      return this.logAndReturn(
        req,
        safeInput,
        'require_approval',
        'approval_required',
        null,
        `Tool "${tool.name}" requires human approval`,
        startedAt,
      );
    }

    const parsedInput = tool.inputSchema.safeParse(req.rawInput);
    if (!parsedInput.success) {
      return this.logAndReturn(
        req,
        safeInput,
        'deny',
        'denied',
        null,
        `Invalid tool input: ${parsedInput.error.issues[0]?.message ?? 'schema mismatch'}`,
        startedAt,
      );
    }

    try {
      const rawOutput = await tool.execute(parsedInput.data, {
        caseId: req.caseId,
        signal: AbortSignal.timeout(tool.timeoutMs),
      });
      const redacted = redactPii(rawOutput) as Record<string, unknown>;
      const validated = tool.outputSchema.parse(redacted) as Record<string, unknown>;

      return this.logAndReturn(req, safeInput, 'allow', 'completed', validated, undefined, startedAt);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Tool execution error';
      if (error instanceof ToolPolicyDeniedError) {
        return this.logAndReturn(req, safeInput, 'deny', 'denied', null, message, startedAt);
      }
      return this.logAndReturn(req, safeInput, 'allow', 'failed', null, message, startedAt);
    }
  }

  private async logAndReturn(
    req: GatewayInvokeInput,
    safeInput: Record<string, unknown>,
    decision: ToolPolicyDecision,
    status: GatewayInvokeResult['status'],
    output: Record<string, unknown> | null,
    error: string | undefined,
    startedAt: number,
  ): Promise<GatewayInvokeResult> {
    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    const logged = await this.options.toolCallLogger.recordToolCall({
      caseId: req.caseId,
      actorId: req.actorId ?? null,
      actorRole: req.actorRole,
      toolName: req.toolName,
      policyDecision: decision,
      input: safeInput,
      output,
      status,
      error: error ?? null,
      durationMs,
      requestId: req.requestId ?? null,
    });

    this.options.logger?.info(
      {
        case_id: req.caseId,
        tool_name: req.toolName,
        policy_decision: decision,
        status,
        duration_ms: durationMs,
      },
      'tool_gateway_call_logged',
    );

    return {
      decision,
      toolCallId: logged.id,
      status,
      output,
      ...(error ? { error } : {}),
    };
  }
}
