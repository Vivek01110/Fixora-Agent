import {
  WORKER_QUEUES,
  pingWorkerPayloadSchema,
  type PingWorkerPayload,
  type StructuredLogger,
} from '@resolveai/shared';

export interface BossJob<TData = unknown> {
  id: string;
  data: TData;
}

export interface BossLike {
  createQueue: (name: string) => Promise<void>;
  work: (
    name: string,
    handler: (jobs: BossJob<unknown>[]) => Promise<void>,
  ) => Promise<string>;
  send: (name: string, data: PingWorkerPayload) => Promise<string | null>;
}

export interface PingWorkerResult {
  ok: true;
  jobId: string;
  triggeredBy: string;
  processedAt: string;
}

/**
 * Validates and executes a single `ping_worker` job payload.
 */
export async function handlePingWorkerJob(
  job: BossJob<unknown>,
  logger: StructuredLogger,
): Promise<PingWorkerResult> {
  const payload = pingWorkerPayloadSchema.parse(job.data);
  const processedAt = new Date().toISOString();

  logger.info(
    {
      job_id: job.id,
      queue: WORKER_QUEUES.PING_WORKER,
      triggered_by: payload.triggeredBy,
      case_id: payload.caseId ?? null,
      requested_at: payload.requestedAt,
      processed_at: processedAt,
    },
    'ping_worker_job_completed',
  );

  return {
    ok: true,
    jobId: job.id,
    triggeredBy: payload.triggeredBy,
    processedAt,
  };
}

/**
 * Creates the `ping_worker` queue, registers its handler, and optionally enqueues
 * a startup verification job.
 */
export async function registerPingWorkerJob(
  boss: BossLike,
  logger: StructuredLogger,
  options: { enqueueStartupPing?: boolean } = {},
): Promise<string | null> {
  await boss.createQueue(WORKER_QUEUES.PING_WORKER);

  await boss.work(WORKER_QUEUES.PING_WORKER, async (jobs) => {
    for (const job of jobs) {
      await handlePingWorkerJob(job, logger);
    }
  });

  if (options.enqueueStartupPing) {
    const jobId = await boss.send(WORKER_QUEUES.PING_WORKER, {
      triggeredBy: 'worker-startup',
      requestedAt: new Date().toISOString(),
    });
    logger.info({ job_id: jobId, queue: WORKER_QUEUES.PING_WORKER }, 'ping_worker_job_enqueued');
    return jobId;
  }

  return null;
}
