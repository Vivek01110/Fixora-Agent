import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpLlmTransport } from './http-llm-provider.js';

describe('createHttpLlmTransport Gemini latency config', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sets minimal thinkingConfig on Gemini 3 small-tier calls and omits on strong tier', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const transport = createHttpLlmTransport({
      LLM_PROVIDER: 'gemini',
      LLM_API_KEY: 'test-key',
      LLM_BASE_URL: '',
    });

    await transport.generateJson({
      model: 'gemini-3.1-flash-lite',
      tier: 'small',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      signal: AbortSignal.timeout(1000),
    });

    await transport.generateJson({
      model: 'gemini-3-flash-preview',
      tier: 'strong',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      signal: AbortSignal.timeout(1000),
    });

    expect((bodies[0]?.generationConfig as Record<string, unknown>)?.thinkingConfig).toEqual({
      thinkingLevel: 'minimal',
    });
    expect(
      (bodies[1]?.generationConfig as Record<string, unknown>)?.thinkingConfig,
    ).toBeUndefined();
  });
});
