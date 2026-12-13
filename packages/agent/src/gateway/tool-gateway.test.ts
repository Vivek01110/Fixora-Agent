import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ToolRegistry } from '../tools/registry.js';
import { ToolPolicyDeniedError } from '../tools/types.js';
import { ToolGateway, type ToolCallLogger } from './tool-gateway.js';

function createMemoryToolLogger() {
  const records: Array<{
    toolName: string;
    policyDecision: string;
    status: string;
    output: Record<string, unknown> | null;
    error?: string | null;
  }> = [];

  const logger: ToolCallLogger = {
    recordToolCall: async (entry) => {
      records.push({
        toolName: entry.toolName,
        policyDecision: entry.policyDecision,
        status: entry.status,
        output: entry.output,
        error: entry.error,
      });
      return { id: `11111111-1111-4111-8111-${String(records.length).padStart(12, '0')}` };
    },
    countByCaseId: async () => records.length,
  };

  return { logger, records };
}

describe('ToolGateway policies, budgets, and PII redaction', () => {
  it('redacts phone numbers and names, logs allow, denies writes, and enforces budgets', async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: 'lookup_sample',
      description: 'Read sample data',
      inputSchema: z.object({ q: z.string() }),
      outputSchema: z.object({ full_name: z.string(), phone: z.string(), note: z.string() }),
      riskLevel: 'low',
      allowedRoles: ['agent', 'engineer'],
      timeoutMs: 1000,
      execute: async () => ({
        full_name: 'Aarav Sharma',
        phone: '+919820000001',
        note: 'Called 9820000001 and emailed aarav@example.com',
      }),
    });
    registry.register({
      name: 'write_production_db',
      description: 'Prohibited write',
      inputSchema: z.object({ sql: z.string() }),
      outputSchema: z.object({ ok: z.boolean() }),
      riskLevel: 'critical',
      allowedRoles: [],
      isWriteAction: true,
      timeoutMs: 1000,
      execute: async () => ({ ok: true }),
    });
    registry.register({
      name: 'guarded_tool',
      description: 'Throws policy error',
      inputSchema: z.object({ path: z.string() }),
      outputSchema: z.object({ ok: z.boolean() }),
      riskLevel: 'low',
      allowedRoles: ['agent'],
      timeoutMs: 1000,
      execute: async () => {
        throw new ToolPolicyDeniedError('Path traversal blocked');
      },
    });

    const { logger, records } = createMemoryToolLogger();
    const gateway = new ToolGateway({
      registry,
      toolCallLogger: logger,
      maxCallsPerCase: 3,
      maxTokensPerCase: 5000,
    });

    const okRes = await gateway.execute({
      caseId: 'case-1',
      actorRole: 'agent',
      toolName: 'lookup_sample',
      rawInput: { q: 'test' },
    });
    expect(okRes.decision).toBe('allow');
    expect(okRes.output).toEqual({
      full_name: '[REDACTED_NAME]',
      phone: '[REDACTED_PHONE]',
      note: 'Called [REDACTED_PHONE] and emailed [REDACTED_EMAIL]',
    });

    const writeRes = await gateway.execute({
      caseId: 'case-1',
      actorRole: 'admin',
      toolName: 'write_production_db',
      rawInput: { sql: 'DELETE FROM loans' },
    });
    expect(writeRes.decision).toBe('deny');
    expect(writeRes.status).toBe('denied');

    const traversalRes = await gateway.execute({
      caseId: 'case-1',
      actorRole: 'agent',
      toolName: 'guarded_tool',
      rawInput: { path: '../../etc/passwd' },
    });
    expect(traversalRes.decision).toBe('deny');

    // 4th call exceeds maxCallsPerCase = 3
    const budgetRes = await gateway.execute({
      caseId: 'case-1',
      actorRole: 'agent',
      toolName: 'lookup_sample',
      rawInput: { q: 'over-budget' },
    });
    expect(budgetRes.decision).toBe('deny');
    expect(budgetRes.error).toContain('budget');
    expect(records).toHaveLength(4);
  });

  it('returns require_approval for high-risk tools and denies when token budget is exceeded', async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: 'config_propose',
      description: 'Propose config change',
      inputSchema: z.object({ key: z.string() }),
      outputSchema: z.object({ ok: z.boolean() }),
      riskLevel: 'high',
      allowedRoles: ['agent'],
      requiresApproval: true,
      timeoutMs: 1000,
      execute: async () => ({ ok: true }),
    });

    const { logger } = createMemoryToolLogger();
    const gateway = new ToolGateway({
      registry,
      toolCallLogger: logger,
      maxCallsPerCase: 10,
      maxTokensPerCase: 100,
      getTokensUsedForCase: () => 50,
    });

    const approvalRes = await gateway.execute({
      caseId: 'case-2',
      actorRole: 'agent',
      toolName: 'config_propose',
      rawInput: { key: 'calling_window' },
    });
    expect(approvalRes.decision).toBe('require_approval');
    expect(approvalRes.status).toBe('approval_required');

    const tokenBudgetGateway = new ToolGateway({
      registry,
      toolCallLogger: logger,
      maxCallsPerCase: 10,
      maxTokensPerCase: 100,
      getTokensUsedForCase: () => 150,
    });

    const tokenDenied = await tokenBudgetGateway.execute({
      caseId: 'case-2',
      actorRole: 'agent',
      toolName: 'config_propose',
      rawInput: { key: 'calling_window' },
      approved: true,
    });
    expect(tokenDenied.decision).toBe('deny');
    expect(tokenDenied.error).toContain('token budget');
  });
});
