import { describe, expect, it } from 'vitest';
import { checkDatabaseHealth, type QueryablePool } from './health.repository.js';

describe('checkDatabaseHealth', () => {
  it('reports up and pgvector enabled when queries succeed', async () => {
    const mockPool: QueryablePool = {
      query: async (sqlText: string) => {
        if (sqlText.includes('pg_extension')) {
          return { rows: [{ has_vector: true }] };
        }
        return { rows: [{ ok: 1 }] };
      },
    };

    const health = await checkDatabaseHealth(mockPool);
    expect(health.status).toBe('up');
    expect(health.pgvector).toBe(true);
    expect(typeof health.latencyMs).toBe('number');
  });

  it('reports pgvector false when extension is missing', async () => {
    const mockPool: QueryablePool = {
      query: async (sqlText: string) => {
        if (sqlText.includes('pg_extension')) {
          return { rows: [{ has_vector: false }] };
        }
        return { rows: [{ ok: 1 }] };
      },
    };

    const health = await checkDatabaseHealth(mockPool);
    expect(health.status).toBe('up');
    expect(health.pgvector).toBe(false);
  });

  it('reports down with error message when database query fails', async () => {
    const mockPool: QueryablePool = {
      query: async () => {
        throw new Error('connection refused');
      },
    };

    const health = await checkDatabaseHealth(mockPool);
    expect(health).toEqual({
      status: 'down',
      pgvector: false,
      error: 'connection refused',
    });
  });
});
