import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { FakeLlmTransport, ResilientLlmClient } from './index.js';

const testSchema = z.object({
  label: z.string(),
  score: z.number(),
});

describe('ResilientLlmClient and FakeLlmTransport', () => {
  it('retries invalid JSON/Zod output and records token usage and cost', async () => {
    const fake = new FakeLlmTransport();
    fake.enqueueResponse('not-json');
    fake.enqueueResponse({ label: 'bug', score: 0.92 });

    const client = new ResilientLlmClient(
      {
        LLM_SMALL_MODEL: 'gpt-4o-mini',
        LLM_STRONG_MODEL: 'gpt-4o',
        LLM_TIMEOUT_MS: 5_000,
        LLM_MAX_RETRIES: 2,
      },
      fake,
    );

    const result = await client.generateStructured({
      tier: 'small',
      systemPrompt: 'test',
      userPrompt: 'hello',
      schema: testSchema,
      caseId: 'case-1',
    });

    expect(result.data).toEqual({ label: 'bug', score: 0.92 });
    expect(result.usage.model).toBe('gpt-4o-mini');
    expect(result.usage.tier).toBe('small');
    expect(result.usage.totalTokens).toBeGreaterThan(0);
    expect(result.usage.costUsd).toBeGreaterThanOrEqual(0);
    expect(client.getRecordedUsage()).toHaveLength(1);
  });

  it('aborts and fails when transport exceeds timeout', async () => {
    const slowTransport = {
      generateJson: async ({ signal }: { signal: AbortSignal }) =>
        new Promise<{ rawText: string; inputTokens: number; outputTokens: number }>(
          (_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('timeout aborted')));
          },
        ),
    };

    const client = new ResilientLlmClient(
      {
        LLM_SMALL_MODEL: 'gpt-4o-mini',
        LLM_STRONG_MODEL: 'gpt-4o',
        LLM_TIMEOUT_MS: 30,
        LLM_MAX_RETRIES: 0,
      },
      slowTransport,
    );

    await expect(
      client.generateStructured({
        tier: 'strong',
        systemPrompt: 'test',
        userPrompt: 'slow',
        schema: testSchema,
      }),
    ).rejects.toThrow();
  });
});
