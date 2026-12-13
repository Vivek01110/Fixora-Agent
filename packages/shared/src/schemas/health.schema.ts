import { z } from 'zod';

export const databaseHealthSchema = z.object({
  status: z.enum(['up', 'down']),
  pgvector: z.boolean(),
  latencyMs: z.number().nonnegative().optional(),
  error: z.string().optional(),
});

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.literal('api'),
  database: databaseHealthSchema,
  requestId: z.string().min(1),
  timestamp: z.string().datetime(),
});

export type DatabaseHealth = z.infer<typeof databaseHealthSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
