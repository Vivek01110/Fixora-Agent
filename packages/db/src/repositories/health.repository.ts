import type { DatabaseHealth } from '@resolveai/shared';

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface QueryablePool {
  query: (sqlText: string) => Promise<{ rows: QueryResultRow[] }>;
}

/**
 * Checks PostgreSQL connectivity and whether the pgvector extension is installed.
 */
export async function checkDatabaseHealth(pool: QueryablePool): Promise<DatabaseHealth> {
  const startedAt = performance.now();

  try {
    await pool.query('SELECT 1 AS ok');
    const extResult = await pool.query(
      "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS has_vector",
    );
    const firstRow = extResult.rows[0];
    const hasVector = Boolean(firstRow && firstRow.has_vector === true);
    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;

    return {
      status: 'up',
      pgvector: hasVector,
      latencyMs,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown database error';
    return {
      status: 'down',
      pgvector: false,
      error: message,
    };
  }
}
