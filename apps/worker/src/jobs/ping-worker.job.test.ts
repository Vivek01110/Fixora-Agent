import { describe, expect, it } from 'vitest';
import { WORKER_QUEUES, createLogger, type PingWorkerPayload } from '@resolveai/shared';
import {
  handlePingWorkerJob,
  registerPingWorkerJob,
  type BossJob,
  type BossLike,
} from './ping-worker.job.js';

describe('ping_worker job', () => {
  it('validates payload and completes successfully', async () => {
    const logger = createLogger('worker', 'silent');
    const result = await handlePingWorkerJob(
      {
        id: 'job-1',
        data: {
          triggeredBy: 'unit-test',
          caseId: 'case-42',
          requestedAt: '2026-12-13T00:00:00.000Z',
        },
      },
      logger,
    );

    expect(result.ok).toBe(true);
    expect(result.jobId).toBe('job-1');
    expect(result.triggeredBy).toBe('unit-test');
  });

  it('rejects malformed job payloads', async () => {
    const logger = createLogger('worker', 'silent');
    await expect(
      handlePingWorkerJob(
        {
          id: 'job-bad',
          data: { triggeredBy: '' },
        },
        logger,
      ),
    ).rejects.toThrow();
  });

  it('creates queue, registers handler, and sends startup ping', async () => {
    const logger = createLogger('worker', 'silent');
    const createdQueues: string[] = [];
    const sentPayloads: PingWorkerPayload[] = [];
    let registeredHandler: ((jobs: BossJob<unknown>[]) => Promise<void>) | undefined;

    const mockBoss: BossLike = {
      createQueue: async (name) => {
        createdQueues.push(name);
      },
      work: async (_name, handler) => {
        registeredHandler = handler;
        return 'worker-sub-1';
      },
      send: async (_name, data) => {
        sentPayloads.push(data);
        return 'startup-job-1';
      },
    };

    const jobId = await registerPingWorkerJob(mockBoss, logger, { enqueueStartupPing: true });

    expect(createdQueues).toEqual([WORKER_QUEUES.PING_WORKER]);
    expect(jobId).toBe('startup-job-1');
    expect(sentPayloads).toHaveLength(1);
    expect(registeredHandler).toBeDefined();

    await registeredHandler?.([
      {
        id: 'startup-job-1',
        data: sentPayloads[0],
      },
    ]);
  });
});
