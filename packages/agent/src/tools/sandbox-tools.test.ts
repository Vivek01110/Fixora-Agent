import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ToolGateway, type ToolCallLogger } from '../gateway/tool-gateway.js';
import { createDefaultToolRegistry } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sandboxRoot = path.resolve(__dirname, '../../../../../resolveai-sandbox');

function createStubToolLogger(): {
  logger: ToolCallLogger;
  entries: Array<{ toolName: string; policyDecision: string; error?: string | null }>;
} {
  const entries: Array<{ toolName: string; policyDecision: string; error?: string | null }> = [];
  return {
    entries,
    logger: {
      recordToolCall: async (entry) => {
        entries.push({
          toolName: entry.toolName,
          policyDecision: entry.policyDecision,
          error: entry.error,
        });
        return { id: `11111111-1111-4111-8111-${String(entries.length).padStart(12, '0')}` };
      },
      countByCaseId: async () => entries.length,
    },
  };
}

describe('Phase 4 sandbox investigation tools', () => {
  it('blocks path traversal, non-SELECT SQL, non-GET API calls, and writes while allowing read-only tools', async () => {
    const { logger, entries } = createStubToolLogger();
    const registry = createDefaultToolRegistry({
      sandboxRootPath: sandboxRoot,
      sandboxApiUrl: 'http://localhost:4100',
      sandboxReadOnlyDbUrl: 'postgresql://sandbox_reader:sandbox_readonly@localhost:5433/resolveai_sandbox',
      sqlExecutor: async () => [{ total_paise: '4500000' }],
      fetchFn: async () =>
        new Response(JSON.stringify({ totalCollectedPaise: 4500000 }), { status: 200 }),
    });

    const gateway = new ToolGateway({
      registry,
      toolCallLogger: logger,
      maxCallsPerCase: 15,
      maxTokensPerCase: 50_000,
    });

    // Traversal blocked and logged as deny
    const traversal = await gateway.execute({
      caseId: 'case-sec',
      actorRole: 'agent',
      toolName: 'read_file',
      rawInput: { path: '../../Fixora-Agent/.env' },
    });
    expect(traversal.decision).toBe('deny');

    // SQL mutation blocked and logged as deny
    const sqlMutation = await gateway.execute({
      caseId: 'case-sec',
      actorRole: 'agent',
      toolName: 'query_database',
      rawInput: { sql: 'DELETE FROM payments' },
    });
    expect(sqlMutation.decision).toBe('deny');

    // Non-GET API call blocked and logged as deny
    const postApi = await gateway.execute({
      caseId: 'case-sec',
      actorRole: 'agent',
      toolName: 'call_sandbox_api',
      rawInput: { method: 'POST', path: '/api/dialer/calls' },
    });
    expect(postApi.decision).toBe('deny');

    // Write tool denied and logged
    const mergeAttempt = await gateway.execute({
      caseId: 'case-sec',
      actorRole: 'agent',
      toolName: 'merge_pull_request',
      rawInput: { prNumber: 12 },
    });
    expect(mergeAttempt.decision).toBe('deny');

    // Legitimate read-only docs, config, code, and log searches succeed
    const docsRes = await gateway.execute({
      caseId: 'case-sec',
      actorRole: 'agent',
      toolName: 'search_docs',
      rawInput: { query: '19:00' },
    });
    expect(docsRes.decision).toBe('allow');
    expect((docsRes.output as { matches: Array<{ isCompliancePolicy: boolean }> }).matches[0]?.isCompliancePolicy).toBe(true);

    const cfgRes = await gateway.execute({
      caseId: 'case-sec',
      actorRole: 'agent',
      toolName: 'read_config',
      rawInput: { fileName: 'calling-rules.json' },
    });
    expect(cfgRes.decision).toBe('allow');

    const sqlOk = await gateway.execute({
      caseId: 'case-sec',
      actorRole: 'agent',
      toolName: 'query_database',
      rawInput: { sql: 'SELECT SUM(amount_paise) AS total_paise FROM payments', limit: 5 },
    });
    expect(sqlOk.decision).toBe('allow');
    expect(entries).toHaveLength(7);
  });
});
