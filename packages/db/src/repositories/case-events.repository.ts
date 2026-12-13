import { sql } from 'drizzle-orm';
import { Client } from 'pg';
import type { DatabaseClient } from '../client.js';

const CASE_UPDATES_CHANNEL = 'case_updates';

export interface ListenClientLike {
  connect: () => Promise<void>;
  query: (sqlText: string) => Promise<unknown>;
  end: () => Promise<void>;
  on: (event: string, listener: (arg: unknown) => void) => void;
}

export type CreateListenClientFn = (connectionString: string) => ListenClientLike;

interface CaseEventHub {
  listeners: Map<string, Set<() => void>>;
  connectPromise: Promise<ListenClientLike> | null;
  client: ListenClientLike | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
}

const hubsByConnString = new Map<string, CaseEventHub>();

function defaultCreateListenClient(connectionString: string): ListenClientLike {
  const useSupabaseSsl =
    connectionString.includes('supabase.') && !connectionString.includes('sslmode=');
  return new Client({
    connectionString,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: useSupabaseSsl ? { rejectUnauthorized: false } : undefined,
  }) as unknown as ListenClientLike;
}

let createListenClient: CreateListenClientFn = defaultCreateListenClient;

/** Test helper to override Postgres LISTEN client construction in unit tests. */
export function setCaseEventClientFactoryForTests(fn?: CreateListenClientFn): void {
  createListenClient = fn ?? defaultCreateListenClient;
}

function getOrCreateHub(connectionString: string): CaseEventHub {
  let hub = hubsByConnString.get(connectionString);
  if (!hub) {
    hub = { listeners: new Map(), connectPromise: null, client: null, reconnectTimer: null };
    hubsByConnString.set(connectionString, hub);
  }
  return hub;
}

function dispatchNotification(hub: CaseEventHub, msg: unknown): void {
  if (!msg || typeof msg !== 'object') return;
  const record = msg as { channel?: string; payload?: string };
  if (record.channel !== CASE_UPDATES_CHANNEL || !record.payload) return;
  const callbacks = hub.listeners.get(record.payload);
  if (!callbacks) return;
  for (const cb of callbacks) {
    cb();
  }
}

function scheduleReconnect(connectionString: string, hub: CaseEventHub): void {
  if (hub.listeners.size === 0 || hub.reconnectTimer) return;
  hub.reconnectTimer = setTimeout(() => {
    hub.reconnectTimer = null;
    if (hub.listeners.size > 0) {
      void ensureHubConnected(connectionString, hub).catch(() => undefined);
    }
  }, 1000);
}

async function ensureHubConnected(
  connectionString: string,
  hub: CaseEventHub,
): Promise<ListenClientLike> {
  if (hub.client) return hub.client;
  if (hub.connectPromise) return hub.connectPromise;

  hub.connectPromise = (async () => {
    const client = createListenClient(connectionString);
    client.on('notification', (msg) => dispatchNotification(hub, msg));
    const handleDrop = () => {
      if (hub.client === client) {
        hub.client = null;
      }
      scheduleReconnect(connectionString, hub);
    };
    client.on('error', handleDrop);
    client.on('end', handleDrop);

    await client.connect();
    await client.query(`LISTEN ${CASE_UPDATES_CHANNEL}`);
    hub.client = client;
    hub.connectPromise = null;
    return client;
  })().catch((err: unknown) => {
    hub.connectPromise = null;
    throw err;
  });

  return hub.connectPromise;
}

/** Pre-warms the shared LISTEN/NOTIFY hub at API server startup to eliminate first-SSE cold TLS lag. */
export async function warmCaseUpdatesListener(connectionString: string): Promise<void> {
  const hub = getOrCreateHub(connectionString);
  await ensureHubConnected(connectionString, hub);
}

/** Closes all shared LISTEN clients (useful for graceful shutdown or tests). */
export async function closeCaseUpdatesListeners(): Promise<void> {
  const entries = [...hubsByConnString.values()];
  hubsByConnString.clear();
  await Promise.all(
    entries.map(async (hub) => {
      if (hub.reconnectTimer) clearTimeout(hub.reconnectTimer);
      hub.listeners.clear();
      const client = hub.client;
      hub.client = null;
      if (client) {
        await client.end().catch(() => undefined);
      }
    }),
  );
}

/**
 * Emits a lightweight PostgreSQL NOTIFY event when a case's artifacts change
 * across API or worker processes.
 */
export async function notifyCaseUpdated(db: DatabaseClient, caseId: string): Promise<void> {
  await db.execute(sql`SELECT pg_notify(${CASE_UPDATES_CHANNEL}, ${caseId})`);
}

/**
 * Subscribes to live updates for a specific case via a shared persistent
 * PostgreSQL LISTEN/NOTIFY multiplexer (zero per-request cold DB connections).
 */
export async function subscribeCaseUpdates(
  connectionString: string,
  caseId: string,
  onUpdate: () => void,
): Promise<() => Promise<void>> {
  const hub = getOrCreateHub(connectionString);
  let caseListeners = hub.listeners.get(caseId);
  if (!caseListeners) {
    caseListeners = new Set();
    hub.listeners.set(caseId, caseListeners);
  }
  caseListeners.add(onUpdate);

  await ensureHubConnected(connectionString, hub);

  return async () => {
    const currentSet = hub.listeners.get(caseId);
    if (currentSet) {
      currentSet.delete(onUpdate);
      if (currentSet.size === 0) {
        hub.listeners.delete(caseId);
      }
    }
  };
}
