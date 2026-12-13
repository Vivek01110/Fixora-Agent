import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.js';

export type DatabaseClient = NodePgDatabase<typeof schema>;

export interface DatabaseConnection {
  pool: Pool;
  db: DatabaseClient;
  close: () => Promise<void>;
}

/**
 * Creates a PostgreSQL connection pool and Drizzle ORM client.
 */
export function createDatabaseConnection(connectionString: string): DatabaseConnection {
  const useSupabaseSsl =
    connectionString.includes('supabase.') && !connectionString.includes('sslmode=');
  const pool = new Pool({
    connectionString,
    max: 6,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 25_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: useSupabaseSsl ? { rejectUnauthorized: false } : undefined,
  });
  const db = drizzle(pool, { schema });

  return {
    pool,
    db,
    close: async () => {
      await pool.end();
    },
  };
}
