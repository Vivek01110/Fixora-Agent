import { z } from 'zod';
import { runScheduledFollowUpSweep, type DatabaseClient } from '@resolveai/db';
import {
  WORKER_QUEUES,
  type FollowUpSweepResult,
  type StructuredLogger,
} from '@resolveai/shared';
import type { BossJob } from './ping-worker.job.js';

export const followUpSweepPayloadSchema = z
  .object({
    triggeredBy: z.string().default('pg_boss'),
    simulatedNowIso: z.string().datetime().optional(),
  })
  .default({});

export interface SweepBossLike {
  createQueue: (name: string) => Promise<void>;
  work: (name: string, handler: (jobs: BossJob<unknown>[]) => Promise<void>) => Promise<string>;
  schedule?: (
    name: string,
    cron: string,
    data?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => Promise<void>;
}

/**
 * Executes an idempotent scheduled ownership sweep via pg-boss at the
 * simulated or wall-clock time.
 */
export async function handleFollowUpSweepJob(
  job: BossJob<unknown>,
  db: DatabaseClient,
  logger: StructuredLogger,
  sweepRunner: typeof runScheduledFollowUpSweep = runScheduledFollowUpSweep,
): Promise<FollowUpSweepResult> {
  const payload = followUpSweepPayloadSchema.parse(job.data ?? {});
  const overrideDate = payload.simulatedNowIso ? new Date(payload.simulatedNowIso) : undefined;
  const result = await sweepRunner(db, overrideDate);

  logger.info(
    {
      job_id: job.id,
      queue: WORKER_QUEUES.FOLLOW_UP_SWEEP,
      triggered_by: payload.triggeredBy,
      ...result,
    },
    'follow_up_sweep_completed',
  );

  return result;
}

export async function registerFollowUpSweepJob(
  boss: SweepBossLike,
  db: DatabaseClient,
  logger: StructuredLogger,
): Promise<void> {
  await boss.createQueue(WORKER_QUEUES.FOLLOW_UP_SWEEP);
  await boss.work(WORKER_QUEUES.FOLLOW_UP_SWEEP, async (jobs) => {
    for (const job of jobs) {
      await handleFollowUpSweepJob(job, db, logger);
    }
  });
  if (boss.schedule) {
    await boss.schedule(WORKER_QUEUES.FOLLOW_UP_SWEEP, '*/5 * * * *', {
      triggeredBy: 'pg_boss_cron',
    });
  }
}
