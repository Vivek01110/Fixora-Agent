import { z } from 'zod';

export const fixRegressionTestModelOutputSchema = z.object({
  testFilePath: z.string().min(5),
  testContent: z.string().min(20),
  expectedFailureReason: z.string().min(5),
});

export const fixPatchModelOutputSchema = z.object({
  targetFile: z.string().min(3),
  updatedContent: z.string().min(20),
  rationale: z.string().min(10),
  riskAssessment: z.string().min(5),
});

export const fixRevisionModelOutputSchema = z.object({
  wrongAssumption: z.string().min(5),
  revisedHypothesis: z.string().min(5),
  targetFile: z.string().min(3),
  updatedContent: z.string().min(20),
  rationale: z.string().min(10),
  riskAssessment: z.string().min(5),
});

export const escalationReportSchema = z.object({
  caseId: z.string().uuid(),
  steps: z.array(z.string().min(3)).min(1),
  evidence: z.array(z.string()),
  attemptedDiffs: z.array(z.string()),
  testOutput: z.string(),
  openQuestions: z.array(z.string()),
  wrongAssumptions: z.array(z.string()),
});

export type FixRegressionTestModelOutput = z.infer<typeof fixRegressionTestModelOutputSchema>;
export type FixPatchModelOutput = z.infer<typeof fixPatchModelOutputSchema>;
export type FixRevisionModelOutput = z.infer<typeof fixRevisionModelOutputSchema>;
export type EscalationReport = z.infer<typeof escalationReportSchema>;
