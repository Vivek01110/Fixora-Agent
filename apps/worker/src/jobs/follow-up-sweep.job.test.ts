import { describe, expect, it, vi } from 'vitest';
import type { DatabaseClient } from '@resolveai/db';
import { WORKER_QUEUES, type StructuredLogger } from '@resolveai/shared';
import {
  handleFollowUpSweepJob,
  registerFollowUpSweepJob,
  type SweepBossLike,
} from './follow-up-sweep.job.js';

function createMockLogger(): StructuredLogger {
  const logger: StructuredLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: () => logger,
  };
  return logger;
}

describe('pg-boss follow-up sweep job', () => {
  it('registers queue, cron schedule, and delegates sweep execution idempotently', async () => {
    const logger = createMockLogger();
    const fakeDb = {} as DatabaseClient;
    const sweepRunner = vi.fn().mockResolvedValue({
      simulatedNow: '2026-12-15T10:00:00.000Z',
      followUpsCreated: 2,
      notificationsCreated: 2,
      escalationsTriggered: 1,
    });

    const result = await handleFollowUpSweepJob(
      {
        id: 'job-sweep-1',
        data: { triggeredBy: 'demo_advance_time', simulatedNowIso: '2026-12-15T10:00:00.000Z' },
      },
      fakeDb,
      logger,
      sweepRunner,
    );

    expect(result.followUpsCreated).toBe(2);
    expect(result.escalationsTriggered).toBe(1);
    expect(sweepRunner).toHaveBeenCalledOnce();

    const boss: SweepBossLike = {
      createQueue: vi.fn().mockResolvedValue(undefined),
      work: vi.fn().mockResolvedValue('worker-id'),
      schedule: vi.fn().mockResolvedValue(undefined),
    };
    await registerFollowUpSweepJob(boss, fakeDb, logger);
    expect(boss.createQueue).toHaveBeenCalledWith(WORKER_QUEUES.FOLLOW_UP_SWEEP);
    expect(boss.schedule).toHaveBeenCalledWith(WORKER_QUEUES.FOLLOW_UP_SWEEP, '*/5 * * * *', {
      triggeredBy: 'pg_boss_cron',
    });
  });
});
