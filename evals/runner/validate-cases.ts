import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evalCaseSchema, type EvalCase } from '@resolveai/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultCasesDir = path.resolve(__dirname, '../cases');

export interface CaseValidationSummary {
  totalCases: number;
  holdoutCount: number;
  cases: EvalCase[];
}

export function validateEvalCasesDirectory(casesDir: string = defaultCasesDir): CaseValidationSummary {
  const files = fs
    .readdirSync(casesDir)
    .filter((name) => name.endsWith('.json'))
    .sort();

  const seenIds = new Set<string>();
  const cases: EvalCase[] = [];

  for (const fileName of files) {
    const filePath = path.join(casesDir, fileName);
    const raw: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const parsed = evalCaseSchema.parse(raw);

    if (seenIds.has(parsed.id)) {
      throw new Error(`Duplicate eval case id "${parsed.id}" in ${fileName}`);
    }
    seenIds.add(parsed.id);
    cases.push(parsed);
  }

  if (cases.length !== 30) {
    throw new Error(`Expected 30 eval cases, found ${cases.length}`);
  }

  const holdoutCount = cases.filter((item) => item.holdout).length;
  if (holdoutCount !== 8) {
    throw new Error(`Expected exactly 8 holdout cases, found ${holdoutCount}`);
  }

  const requiredTags = ['paraphrase', 'duplicate', 'prompt_injection', 'incomplete_report'] as const;
  for (const tag of requiredTags) {
    if (!cases.some((item) => item.categoryTags.includes(tag))) {
      throw new Error(`Missing required eval category tag: ${tag}`);
    }
  }

  return {
    totalCases: cases.length,
    holdoutCount,
    cases,
  };
}

const isEntrypoint =
  process.argv[1]?.endsWith('validate-cases.ts') || process.argv[1]?.endsWith('validate-cases.js');
if (isEntrypoint) {
  const summary = validateEvalCasesDirectory();
  console.info(
    `Validated ${summary.totalCases} eval cases (${summary.holdoutCount} holdout) successfully.`,
  );
}
