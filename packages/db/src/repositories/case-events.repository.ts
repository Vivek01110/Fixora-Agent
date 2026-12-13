import { sql } from 'drizzle-orm';
import { Client } from 'pg';
import type { DatabaseClient } from '../client.js';

const CASE_UPDATES_CHANNEL = 'case_updates';

/**
 * Emits a lightweight PostgreSQL NOTIFY event when a case's artifacts change
 * across API or worker processes.
 */
export async function notifyCaseUpdated(db: DatabaseClient, caseId: string): Promise<void> {
  await db.execute(sql`SELECT pg_notify(${CASE_UPDATES_CHANNEL}, ${caseId})`);
}

/**
 * Subscribes to live updates for a specific case via PostgreSQL LISTEN/NOTIFY.
 */
export async function subscribeCaseUpdates(
  connectionString: string,
  caseId: string,
  onUpdate: () => void,
): Promise<() => Promise<void>> {
  const useSupabaseSsl =
    connectionString.includes('supabase.') && !connectionString.includes('sslmode=');
  const client = new Client({
    connectionString,
    ssl: useSupabaseSsl ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  client.on('notification', (msg) => {
    if (msg.channel === CASE_UPDATES_CHANNEL && msg.payload === caseId) {
      onUpdate();
    }
  });

  await client.query(`LISTEN ${CASE_UPDATES_CHANNEL}`);

  return async () => {
    try {
      await client.query(`UNLISTEN ${CASE_UPDATES_CHANNEL}`);
    } finally {
      await client.end();
    }
  };
}
