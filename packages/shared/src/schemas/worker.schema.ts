import { z } from 'zod';

export const pingWorkerPayloadSchema = z.object({
  triggeredBy: z.string().min(1),
  caseId: z.string().min(1).optional(),
  requestedAt: z.string().datetime(),
});

export type PingWorkerPayload = z.infer<typeof pingWorkerPayloadSchema>;
