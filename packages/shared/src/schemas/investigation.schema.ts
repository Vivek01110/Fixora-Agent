import { z } from 'zod';

export const toolPolicyDecisionSchema = z.enum(['allow', 'require_approval', 'deny']);
export const toolRiskLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);

export const toolCallRecordSchema = z.object({
  id: z.string().uuid(),
  toolName: z.string().min(1),
  policyDecision: toolPolicyDecisionSchema,
  input: z.record(z.unknown()),
  output: z.record(z.unknown()).nullable(),
  status: z.string().min(1),
  error: z.string().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  createdAt: z.string().datetime(),
});

export const investigationNextActionSchema = z.enum([
  'fix',
  'config_change_request',
  'explain_intended_behavior',
  'escalate',
]);

export const investigationPlanModelOutputSchema = z.object({
  expectedBehavior: z.string().min(5),
  actualBehavior: z.string().min(5),
  hypotheses: z
    .array(
      z.object({
        statement: z.string().min(5),
        confidence: z.number().min(0).max(1),
      }),
    )
    .min(1)
    .max(4),
  toolRequests: z
    .array(
      z.object({
        toolName: z.string().min(1),
        input: z.record(z.unknown()),
      }),
    )
    .max(6),
});

export const investigationConclusionModelOutputSchema = z.object({
  expectedBehavior: z.string().min(5),
  actualBehavior: z.string().min(5),
  hypothesisVerdicts: z.array(
    z.object({
      statement: z.string().min(5),
      status: z.enum(['proposed', 'testing', 'confirmed', 'rejected']),
      confidence: z.number().min(0).max(1),
    }),
  ),
  rootCause: z.string().min(10),
  citedEvidenceIds: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  nextAction: investigationNextActionSchema,
  complianceRuleDetected: z.boolean(),
  changeRequestSummary: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});

export type ToolPolicyDecision = z.infer<typeof toolPolicyDecisionSchema>;
export type ToolRiskLevel = z.infer<typeof toolRiskLevelSchema>;
export type ToolCallRecord = z.infer<typeof toolCallRecordSchema>;
export type InvestigationNextAction = z.infer<typeof investigationNextActionSchema>;
export type InvestigationPlanModelOutput = z.infer<typeof investigationPlanModelOutputSchema>;
export type InvestigationConclusionModelOutput = z.infer<
  typeof investigationConclusionModelOutputSchema
>;
