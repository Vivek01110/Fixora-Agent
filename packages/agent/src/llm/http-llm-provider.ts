import type { LlmEnv } from '@resolveai/shared';
import type { RawLlmGenerateInput, RawLlmGenerateOutput, RawLlmTransport } from './types.js';

interface OpenAiChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

interface AnthropicResponse {
  content?: Array<{ text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

/**
 * Creates a provider-neutral HTTP transport for OpenAI-compatible, Anthropic, or Gemini APIs.
 */
export function createHttpLlmTransport(
  env: Pick<LlmEnv, 'LLM_PROVIDER' | 'LLM_API_KEY' | 'LLM_BASE_URL'>,
): RawLlmTransport {
  if (!env.LLM_API_KEY) {
    throw new Error(`LLM_API_KEY is required when LLM_PROVIDER=${env.LLM_PROVIDER}`);
  }

  return {
    generateJson: async (input: RawLlmGenerateInput): Promise<RawLlmGenerateOutput> => {
      if (env.LLM_PROVIDER === 'anthropic') {
        const url = env.LLM_BASE_URL || 'https://api.anthropic.com/v1/messages';
        const res = await fetch(url, {
          method: 'POST',
          signal: input.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': env.LLM_API_KEY,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: input.model,
            max_tokens: 1500,
            system: input.systemPrompt,
            messages: [{ role: 'user', content: input.userPrompt }],
          }),
        });
        if (!res.ok) throw new Error(`Anthropic API error: ${res.status}`);
        const json = (await res.json()) as AnthropicResponse;
        return {
          rawText: json.content?.[0]?.text ?? '{}',
          inputTokens: json.usage?.input_tokens ?? 0,
          outputTokens: json.usage?.output_tokens ?? 0,
        };
      }

      if (env.LLM_PROVIDER === 'gemini') {
        const base = env.LLM_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/models';
        const url = `${base}/${input.model}:generateContent?key=${encodeURIComponent(env.LLM_API_KEY)}`;
        const thinkingConfig =
          input.tier === 'small'
            ? input.model.includes('gemini-3')
              ? { thinkingLevel: 'minimal' }
              : input.model.includes('gemini-2.5')
                ? { thinkingBudget: 0 }
                : undefined
            : undefined;
        const generationConfig: Record<string, unknown> = {
          responseMimeType: 'application/json',
          ...(thinkingConfig ? { thinkingConfig } : {}),
        };
        const res = await fetch(url, {
          method: 'POST',
          signal: input.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: input.systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: input.userPrompt }] }],
            generationConfig,
          }),
        });
        if (!res.ok) throw new Error(`Gemini API error: ${res.status}`);
        const json = (await res.json()) as GeminiResponse;
        const parts = json.candidates?.[0]?.content?.parts ?? [];
        const answerText =
          parts
            .filter((part) => !part.thought && typeof part.text === 'string')
            .map((part) => part.text ?? '')
            .join('') || '{}';
        return {
          rawText: answerText,
          inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
        };
      }

      const url = env.LLM_BASE_URL || 'https://api.openai.com/v1/chat/completions';
      const res = await fetch(url, {
        method: 'POST',
        signal: input.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model: input.model,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: input.systemPrompt },
            { role: 'user', content: input.userPrompt },
          ],
        }),
      });
      if (!res.ok) throw new Error(`OpenAI-compatible API error: ${res.status}`);
      const json = (await res.json()) as OpenAiChatResponse;
      return {
        rawText: json.choices?.[0]?.message?.content ?? '{}',
        inputTokens: json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.completion_tokens ?? 0,
      };
    },
  };
}
