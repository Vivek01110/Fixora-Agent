import { z } from 'zod';

const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
const logLevelSchema = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  .default('info');

export const dbEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection URL'),
});

export const apiEnvSchema = dbEnvSchema.extend({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  LOG_LEVEL: logLevelSchema,
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('resolveai-dev-jwt-secret-change-in-production'),
  JWT_EXPIRES_IN: z.string().min(1).default('7d'),
  AUTH_COOKIE_NAME: z.string().min(1).default('resolveai_token'),
});

export const llmEnvSchema = z.object({
  LLM_PROVIDER: z.enum(['openai', 'anthropic', 'gemini', 'fake']).default('fake'),
  LLM_SMALL_MODEL: z.string().min(1).default('gpt-4o-mini'),
  LLM_STRONG_MODEL: z.string().min(1).default('gpt-4o'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_BASE_URL: z.string().optional().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(500).default(20_000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
});

export const sandboxBudgetEnvSchema = z.object({
  SANDBOX_ROOT_PATH: z.string().min(1).default('../resolveai-sandbox'),
  SANDBOX_API_URL: z.string().url().default('http://localhost:4100'),
  SANDBOX_READONLY_DATABASE_URL: z
    .string()
    .url()
    .default('postgresql://sandbox_reader:sandbox_readonly@localhost:5433/resolveai_sandbox'),
  AGENT_MAX_TOOL_CALLS_PER_CASE: z.coerce.number().int().min(1).max(100).default(12),
  AGENT_MAX_TOKENS_PER_CASE: z.coerce.number().int().min(500).max(500_000).default(50_000),
});

export const fixRunnerEnvSchema = z.object({
  GITHUB_TOKEN: z.string().optional().default(''),
  GITHUB_SANDBOX_OWNER: z.string().optional().default(''),
  GITHUB_SANDBOX_REPO: z.string().min(1).default('resolveai-sandbox'),
  GITHUB_SANDBOX_BASE_BRANCH: z.string().min(1).default('main'),
  SANDBOX_TEST_RUNNER_MODE: z.enum(['docker', 'local']).default('docker'),
  SANDBOX_TEST_RUNNER_IMAGE: z.string().min(1).default('resolveai-sandbox-runner:latest'),
  SANDBOX_TEST_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
  FIX_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(2).default(2),
});

export const workerEnvSchema = dbEnvSchema
  .extend(llmEnvSchema.shape)
  .extend(sandboxBudgetEnvSchema.shape)
  .extend(fixRunnerEnvSchema.shape)
  .extend({
    LOG_LEVEL: logLevelSchema,
    WORKER_HEALTH_JOB_INTERVAL_MS: z.coerce.number().int().min(1_000).default(60_000),
    WORKER_RUN_STARTUP_PING: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
  });

export type DbEnv = z.infer<typeof dbEnvSchema>;
export type ApiEnv = z.infer<typeof apiEnvSchema>;
export type LlmEnv = z.infer<typeof llmEnvSchema>;
export type SandboxBudgetEnv = z.infer<typeof sandboxBudgetEnvSchema>;
export type FixRunnerEnv = z.infer<typeof fixRunnerEnvSchema>;
export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function loadRootEnvIfNeeded(): void {
  if (typeof process === 'undefined' || process.env.DATABASE_URL) return;
  const builtin = (
    process as unknown as {
      getBuiltinModule?: (name: string) => Record<string, (...args: string[]) => unknown> | undefined;
    }
  ).getBuiltinModule;
  const fsMod = builtin?.('node:fs') as
    | { existsSync: (p: string) => boolean }
    | undefined;
  const pathMod = builtin?.('node:path') as
    | { resolve: (...paths: string[]) => string }
    | undefined;
  if (!fsMod || !pathMod) return;

  for (const rel of ['.env', '../.env', '../../.env']) {
    const candidate = pathMod.resolve(process.cwd(), rel);
    if (fsMod.existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

/**
 * Validates process environment variables with the given Zod schema and raises
 * a concise configuration error listing invalid fields.
 */
export function parseEnv<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  rawEnv: Record<string, string | undefined> = process.env,
): z.infer<TSchema> {
  if (rawEnv === process.env) {
    loadRootEnvIfNeeded();
  }
  const parsed = schema.safeParse(rawEnv);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
