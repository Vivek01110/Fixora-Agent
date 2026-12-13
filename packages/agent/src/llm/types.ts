import type { z } from 'zod';

export type LlmTier = 'small' | 'strong';

export interface LlmUsageRecord {
  model: string;
  tier: LlmTier;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  latencyMs: number;
  caseId?: string;
}

export interface LlmStructuredRequest<TSchema extends z.ZodTypeAny> {
  tier: LlmTier;
  systemPrompt: string;
  userPrompt: string;
  schema: TSchema;
  caseId?: string;
  signal?: AbortSignal;
}

export interface LlmStructuredResponse<TData> {
  data: TData;
  usage: LlmUsageRecord;
}

export interface RawLlmGenerateInput {
  model: string;
  tier: LlmTier;
  systemPrompt: string;
  userPrompt: string;
  signal: AbortSignal;
}

export interface RawLlmGenerateOutput {
  rawText: string;
  inputTokens: number;
  outputTokens: number;
}

export interface RawLlmTransport {
  generateJson: (input: RawLlmGenerateInput) => Promise<RawLlmGenerateOutput>;
}

export interface LlmClient {
  generateStructured: <TSchema extends z.ZodTypeAny>(
    request: LlmStructuredRequest<TSchema>,
  ) => Promise<LlmStructuredResponse<z.infer<TSchema>>>;
  getRecordedUsage: () => readonly LlmUsageRecord[];
}
