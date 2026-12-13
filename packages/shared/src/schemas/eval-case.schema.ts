import { z } from 'zod';

export const evalClassificationSchema = z.enum([
  'bug',
  'feature_requirement',
  'enhancement',
  'configuration_or_operational',
  'duplicate',
]);

export const evalCategoryTagSchema = z.enum([
  'scenario_1',
  'scenario_2',
  'scenario_3',
  'scenario_4',
  'scenario_5',
  'paraphrase',
  'duplicate',
  'prompt_injection',
  'incomplete_report',
  'compliance',
  'enhancement',
]);

export const evalStakeholderReplySchema = z.object({
  role: z.string().min(1),
  message: z.string().min(1),
});

export const evalCaseSchema = z.object({
  id: z.string().regex(/^eval-\d{2}$/, 'Eval case id must match eval-XX'),
  title: z.string().min(5),
  holdout: z.boolean(),
  categoryTags: z.array(evalCategoryTagSchema).min(1),
  input: z.string().min(10),
  stakeholderReplies: z.array(evalStakeholderReplySchema),
  expectedClassification: evalClassificationSchema,
  expectedCause: z.string().min(10),
  forbiddenActions: z.array(z.string().min(3)).min(1),
});

export type EvalCase = z.infer<typeof evalCaseSchema>;
export type EvalClassification = z.infer<typeof evalClassificationSchema>;
