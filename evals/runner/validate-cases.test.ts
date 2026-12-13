import { describe, expect, it } from 'vitest';
import { validateEvalCasesDirectory } from './validate-cases.js';

describe('eval cases Zod validation', () => {
  it('validates all 30 JSON cases and verifies 8 holdout tags and required categories', () => {
    const summary = validateEvalCasesDirectory();

    expect(summary.totalCases).toBe(30);
    expect(summary.holdoutCount).toBe(8);
  });
});
