import { describe, expect, it, vi } from 'vitest';
import type { DatabaseClient } from '../client.js';
import { auditEvents, caseFacts, messages, openQuestions } from '../schema/index.js';
import { AgentArtifactsRepository } from './agent-artifacts.repository.js';

describe('AgentArtifactsRepository.recordIntakeTurn batching and resolution', () => {
  it('batches inserts, marks open questions answered on resolveOpenQuestions, and skips notify when requested', async () => {
    const insertedTables: string[] = [];
    const updatedTables: string[] = [];
    let notifyCalls = 0;

    const fakeTx = {
      select: () => ({
        from: (tbl: unknown) => ({
          where: async () => (tbl === caseFacts ? [{ factKey: 'env' }] : [{ question: 'Old q?' }]),
        }),
      }),
      update: (tbl: unknown) => ({
        set: () => ({
          where: async () => {
            if (tbl === openQuestions) updatedTables.push('open_questions');
          },
        }),
      }),
      insert: (tbl: unknown) => ({
        values: (vals: unknown) => {
          if (tbl === caseFacts) insertedTables.push(`case_facts:${Array.isArray(vals) ? vals.length : 1}`);
          if (tbl === openQuestions) insertedTables.push(`open_questions:${Array.isArray(vals) ? vals.length : 1}`);
          if (tbl === auditEvents) insertedTables.push('audit_events');
          if (tbl === messages) {
            return {
              returning: async () => [{ id: '11111111-1111-4111-8111-111111111111' }],
            };
          }
          return Promise.resolve();
        },
      }),
    };

    const fakeDb = {
      transaction: async <T>(fn: (tx: typeof fakeTx) => Promise<T>) => fn(fakeTx),
      execute: async () => {
        notifyCalls += 1;
        return { rows: [] };
      },
    } as unknown as DatabaseClient;

    const repo = new AgentArtifactsRepository(fakeDb);
    await repo.recordIntakeTurn({
      caseId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
      facts: [
        { factKey: 'env', value: 'prod', source: 'requester' },
        { factKey: 'date', value: '2026-12-10', source: 'requester' },
        { factKey: 'channel', value: 'API', source: 'requester' },
      ],
      newQuestions: [],
      agentReply: 'Thank you, we have enough context.',
      resolveOpenQuestions: true,
      skipNotify: true,
    });

    expect(updatedTables).toEqual(['open_questions']);
    expect(insertedTables).toContain('case_facts:2');
    expect(insertedTables).toContain('audit_events');
    expect(notifyCalls).toBe(0);

    vi.restoreAllMocks();
  });
});
