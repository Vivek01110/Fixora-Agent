import type { LlmEnv, StructuredLogger } from '@resolveai/shared';
import { FakeLlmTransport } from './fake-llm-provider.js';
import { createHttpLlmTransport } from './http-llm-provider.js';
import { ResilientLlmClient } from './resilient-llm.js';
import type { LlmClient } from './types.js';

export * from './types.js';
export * from './pricing.js';
export * from './resilient-llm.js';
export * from './http-llm-provider.js';
export * from './fake-llm-provider.js';

export function createLlmClientFromEnv(
  env: LlmEnv,
  logger?: StructuredLogger,
): LlmClient {
  const transport =
    env.LLM_PROVIDER === 'fake' || !env.LLM_API_KEY
      ? new FakeLlmTransport()
      : createHttpLlmTransport(env);

  return new ResilientLlmClient(env, transport, logger);
}
