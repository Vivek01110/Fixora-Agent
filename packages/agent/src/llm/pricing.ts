interface ModelRates {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

const MODEL_PRICING: Readonly<Record<string, ModelRates>> = {
  'gpt-4o-mini': { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  'gpt-4o': { inputPerMillionUsd: 2.5, outputPerMillionUsd: 10.0 },
  'gemini-2.5-flash': { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  'gemini-2.5-pro': { inputPerMillionUsd: 1.25, outputPerMillionUsd: 10.0 },
  'gemini-3.1-flash-lite': { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  'gemini-3-flash-preview': { inputPerMillionUsd: 0.25, outputPerMillionUsd: 1.0 },
  'claude-3-5-haiku': { inputPerMillionUsd: 0.8, outputPerMillionUsd: 4.0 },
  'claude-3-7-sonnet': { inputPerMillionUsd: 3.0, outputPerMillionUsd: 15.0 },
};

const DEFAULT_RATE: ModelRates = { inputPerMillionUsd: 1.0, outputPerMillionUsd: 3.0 };

export function estimateTokenCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const rates = MODEL_PRICING[model] ?? DEFAULT_RATE;
  const cost =
    (inputTokens / 1_000_000) * rates.inputPerMillionUsd +
    (outputTokens / 1_000_000) * rates.outputPerMillionUsd;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
