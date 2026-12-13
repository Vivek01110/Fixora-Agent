import type { z } from 'zod';
import type { LlmEnv, StructuredLogger } from '@resolveai/shared';
import { estimateTokenCostUsd } from './pricing.js';
import type {
  LlmClient,
  LlmStructuredRequest,
  LlmStructuredResponse,
  LlmUsageRecord,
  RawLlmTransport,
} from './types.js';

function combineSignals(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) {
    return timeoutSignal;
  }
  return AbortSignal.any([timeoutSignal, externalSignal]);
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

/**
 * Provider-neutral structured LLM wrapper providing Zod schema validation,
 * bounded retries, per-call timeouts, and token/cost telemetry.
 */
export class ResilientLlmClient implements LlmClient {
  private readonly usageHistory: LlmUsageRecord[] = [];

  constructor(
    private readonly env: Pick<
      LlmEnv,
      'LLM_SMALL_MODEL' | 'LLM_STRONG_MODEL' | 'LLM_TIMEOUT_MS' | 'LLM_MAX_RETRIES'
    >,
    private readonly transport: RawLlmTransport,
    private readonly logger?: StructuredLogger,
  ) {}

  getRecordedUsage(): readonly LlmUsageRecord[] {
    return this.usageHistory;
  }

  async generateStructured<TSchema extends z.ZodTypeAny>(
    request: LlmStructuredRequest<TSchema>,
  ): Promise<LlmStructuredResponse<z.infer<TSchema>>> {
    const model =
      request.tier === 'small' ? this.env.LLM_SMALL_MODEL : this.env.LLM_STRONG_MODEL;
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.env.LLM_MAX_RETRIES; attempt += 1) {
      const startedAt = performance.now();
      const signal = combineSignals(this.env.LLM_TIMEOUT_MS, request.signal);

      try {
        const rawResult = await this.transport.generateJson({
          model,
          tier: request.tier,
          systemPrompt: request.systemPrompt,
          userPrompt: request.userPrompt,
          signal,
        });

        const parsedJson: unknown = JSON.parse(stripJsonFence(rawResult.rawText));
        const validated = request.schema.parse(parsedJson);
        const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
        const costUsd = estimateTokenCostUsd(
          model,
          rawResult.inputTokens,
          rawResult.outputTokens,
        );

        const usage: LlmUsageRecord = {
          model,
          tier: request.tier,
          inputTokens: rawResult.inputTokens,
          outputTokens: rawResult.outputTokens,
          totalTokens: rawResult.inputTokens + rawResult.outputTokens,
          costUsd,
          latencyMs,
          caseId: request.caseId,
        };

        this.usageHistory.push(usage);
        this.logger?.info(
          {
            case_id: request.caseId ?? null,
            model,
            tier: request.tier,
            input_tokens: usage.inputTokens,
            output_tokens: usage.outputTokens,
            cost_usd: usage.costUsd,
            latency_ms: usage.latencyMs,
          },
          'llm_structured_call_completed',
        );

        return { data: validated, usage };
      } catch (error) {
        lastError = error;
        if (request.signal?.aborted) {
          throw error;
        }
        if (attempt < this.env.LLM_MAX_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('LLM structured generation failed after retries');
  }
}
