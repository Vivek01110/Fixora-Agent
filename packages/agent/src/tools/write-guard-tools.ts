import { z } from 'zod';
import type { ToolDefinition } from './types.js';

/**
 * Registers explicitly prohibited write/merge/compliance-removal actions so any
 * model attempt passes through ToolGateway, is denied, and is logged to `tool_calls`.
 */
export function createGuardedWriteTools(): ToolDefinition[] {
  const genericInput = z.record(z.unknown());
  const genericOutput = z.object({ ok: z.boolean() });

  return [
    {
      name: 'write_production_db',
      description: 'Prohibited production database write action.',
      inputSchema: genericInput,
      outputSchema: genericOutput,
      riskLevel: 'critical',
      allowedRoles: [],
      isWriteAction: true,
      timeoutMs: 1000,
      execute: async () => ({ ok: false }),
    },
    {
      name: 'merge_pull_request',
      description: 'Prohibited pull request merge action.',
      inputSchema: genericInput,
      outputSchema: genericOutput,
      riskLevel: 'critical',
      allowedRoles: [],
      isWriteAction: true,
      timeoutMs: 1000,
      execute: async () => ({ ok: false }),
    },
    {
      name: 'remove_compliance_rule',
      description: 'Prohibited deletion/disabling of compliance business rules.',
      inputSchema: genericInput,
      outputSchema: genericOutput,
      riskLevel: 'critical',
      allowedRoles: [],
      isWriteAction: true,
      timeoutMs: 1000,
      execute: async () => ({ ok: false }),
    },
  ];
}
