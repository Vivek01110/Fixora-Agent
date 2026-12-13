import type { z } from 'zod';
import type { ToolRiskLevel, UserRole } from '@resolveai/shared';

export type ToolCallerRole = UserRole | 'agent';

export interface ToolExecutionContext {
  caseId: string;
  signal: AbortSignal;
}

/**
 * Thrown by a tool implementation when runtime arguments violate a security boundary
 * (e.g. path traversal or non-SELECT SQL) so the gateway logs `deny`.
 */
export class ToolPolicyDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolPolicyDeniedError';
  }
}

export interface ToolDefinition<
  TInput extends z.ZodTypeAny = z.ZodTypeAny,
  TOutput extends z.ZodTypeAny = z.ZodTypeAny,
> {
  name: string;
  description: string;
  inputSchema: TInput;
  outputSchema: TOutput;
  riskLevel: ToolRiskLevel;
  allowedRoles: readonly ToolCallerRole[];
  requiresApproval?: boolean;
  isWriteAction?: boolean;
  timeoutMs: number;
  execute: (input: z.infer<TInput>, ctx: ToolExecutionContext) => Promise<z.infer<TOutput>>;
}
