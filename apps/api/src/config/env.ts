import { apiEnvSchema, parseEnv, type ApiEnv } from '@resolveai/shared';

export function loadApiEnv(rawEnv: Record<string, string | undefined> = process.env): ApiEnv {
  return parseEnv(apiEnvSchema, rawEnv);
}
