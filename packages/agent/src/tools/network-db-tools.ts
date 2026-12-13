import { Pool } from 'pg';
import { z } from 'zod';
import { ToolPolicyDeniedError, type ToolDefinition } from './types.js';

const FORBIDDEN_SQL_REGEX =
  /\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|call|execute|pg_sleep|pg_terminate_backend)\b/i;

const ALLOWED_GET_PREFIXES = [
  '/health',
  '/api/dashboard/',
  '/api/dialer/eligibility',
  '/api/reports/',
] as const;

export type ReadOnlySqlExecutor = (sqlText: string, limit: number) => Promise<Record<string, unknown>[]>;

/**
 * Validates that a SQL query is strictly a single read-only SELECT statement.
 */
export function assertReadOnlySelectSql(rawSql: string): string {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    throw new ToolPolicyDeniedError('SQL query cannot be empty');
  }
  if (trimmed.includes(';') || trimmed.includes('--') || trimmed.includes('/*')) {
    throw new ToolPolicyDeniedError('Multi-statement SQL and SQL comments are forbidden');
  }
  if (!/^select\b/i.test(trimmed)) {
    throw new ToolPolicyDeniedError('Only SELECT queries are permitted on sandbox database');
  }
  if (FORBIDDEN_SQL_REGEX.test(trimmed)) {
    throw new ToolPolicyDeniedError('Forbidden SQL keyword detected in read-only query');
  }
  return trimmed;
}

export function createDefaultSqlExecutor(connectionString: string): ReadOnlySqlExecutor {
  const useSupabaseSsl =
    connectionString.includes('supabase.') && !connectionString.includes('sslmode=');
  const pool = new Pool({
    connectionString,
    max: 3,
    ssl: useSupabaseSsl ? { rejectUnauthorized: false } : undefined,
  });
  return async (sqlText: string, limit: number) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      await client.query('SET LOCAL statement_timeout = 3000');
      const res = await client.query(`SELECT * FROM (${sqlText}) AS sandbox_q LIMIT $1`, [limit]);
      await client.query('COMMIT');
      return res.rows as Record<string, unknown>[];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
}

export interface NetworkDbToolConfig {
  sandboxApiUrl: string;
  sandboxReadOnlyDbUrl: string;
  sqlExecutor?: ReadOnlySqlExecutor;
  fetchFn?: typeof fetch;
}

export function createNetworkAndDbTools(config: NetworkDbToolConfig): ToolDefinition[] {
  const fetchFn = config.fetchFn ?? fetch;
  const sqlExec = config.sqlExecutor ?? createDefaultSqlExecutor(config.sandboxReadOnlyDbUrl);

  const callSandboxApi: ToolDefinition = {
    name: 'call_sandbox_api',
    description: 'Invoke allowlisted GET-only read endpoints on resolveai-sandbox.',
    inputSchema: z.object({
      method: z.string().default('GET'),
      path: z.string().min(1),
    }),
    outputSchema: z.object({
      status: z.number().int(),
      body: z.unknown(),
    }),
    riskLevel: 'low',
    allowedRoles: ['agent', 'engineer', 'product_manager', 'admin'],
    timeoutMs: 4000,
    execute: async ({ method, path }, ctx) => {
      if (method.toUpperCase() !== 'GET') {
        throw new ToolPolicyDeniedError(`HTTP method "${method}" is forbidden; only GET is allowed`);
      }
      if (!path.startsWith('/') || path.includes('..')) {
        throw new ToolPolicyDeniedError(`Invalid sandbox API path: "${path}"`);
      }
      if (!ALLOWED_GET_PREFIXES.some((prefix) => path.startsWith(prefix))) {
        throw new ToolPolicyDeniedError(`Sandbox API path "${path}" is not in GET allowlist`);
      }

      const targetUrl = new URL(path, config.sandboxApiUrl);
      const res = await fetchFn(targetUrl, { method: 'GET', signal: ctx.signal });
      const body: unknown = await res.json().catch(() => null);
      return { status: res.status, body };
    },
  };

  const queryDatabase: ToolDefinition = {
    name: 'query_database',
    description: 'Run a single read-only SELECT query against sandbox_reader Postgres (max 50 rows).',
    inputSchema: z.object({
      sql: z.string().min(6),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    outputSchema: z.object({
      rowCount: z.number().int().nonnegative(),
      rows: z.array(z.record(z.unknown())),
    }),
    riskLevel: 'medium',
    allowedRoles: ['agent', 'engineer', 'admin'],
    timeoutMs: 4000,
    execute: async ({ sql, limit }) => {
      const safeSql = assertReadOnlySelectSql(sql);
      const rows = await sqlExec(safeSql, limit);
      return { rowCount: rows.length, rows };
    },
  };

  const reproduceIssue: ToolDefinition = {
    name: 'reproduce_issue',
    description: 'Run a safe read-only reproduction probe against a sandbox scenario.',
    inputSchema: z.object({
      scenario: z.enum(['dashboard_collections', 'dialer_window', 'reports_conflict']),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2026-12-10'),
      atIso: z.string().datetime().default('2026-12-10T14:00:00.000Z'),
    }),
    outputSchema: z.object({
      reproduced: z.boolean(),
      summary: z.string(),
      observed: z.record(z.unknown()),
    }),
    riskLevel: 'low',
    allowedRoles: ['agent', 'engineer', 'product_manager', 'admin'],
    timeoutMs: 5000,
    execute: async ({ scenario, date, atIso }, ctx) => {
      const pathMap: Record<string, string> = {
        dashboard_collections: `/api/dashboard/collections?date=${date}`,
        dialer_window: `/api/dialer/eligibility?loanId=bbbbbbbb-bbbb-4bbb-8bbb-000000000001&at=${encodeURIComponent(atIso)}`,
        reports_conflict: `/api/reports/collections-summary?date=${date}&department=finance`,
      };
      const targetUrl = new URL(pathMap[scenario] ?? '/health', config.sandboxApiUrl);
      const res = await fetchFn(targetUrl, { method: 'GET', signal: ctx.signal });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return {
        reproduced: true,
        summary: `GET ${targetUrl.pathname} returned HTTP ${res.status}`,
        observed: { httpStatus: res.status, payload: data },
      };
    },
  };

  return [callSandboxApi, queryDatabase, reproduceIssue];
}
