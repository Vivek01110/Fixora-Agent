import type { z } from 'zod';

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly payload?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/**
 * Fetches JSON from the API and validates the response against a Zod schema.
 */
export async function fetchValidatedJson<TSchema extends z.ZodTypeAny>(
  input: RequestInfo | URL,
  schema: TSchema,
  init?: RequestInit,
): Promise<z.infer<TSchema>> {
  const response = await fetch(input, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...init?.headers,
    },
  });

  const payload: unknown = await response.json().catch(() => null);
  const parsed = schema.safeParse(payload);
  if (parsed.success) {
    return parsed.data;
  }

  if (!response.ok) {
    throw new ApiClientError(`Request failed with status ${response.status}`, response.status, payload);
  }

  throw new ApiClientError('API response failed schema validation', response.status, parsed.error.flatten());
}
