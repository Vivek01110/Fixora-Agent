import fs from 'node:fs';
import path from 'node:path';
import { ToolPolicyDeniedError } from '../tools/types.js';

const PROTECTED_PATTERNS = [
  /^\.github\//i,
  /^config\/calling-rules\.json$/i,
  /^config\/reporting-rules\.json$/i,
  /^docs\/business_rules\.md$/i,
  /^sql\//i,
  /^dockerfile/i,
  /^package(-lock)?\.json$/i,
];

const TEST_FILE_PATTERN = /(^|\/)(__tests__\/|tests\/|.*\.test\.tsx?$|.*\.spec\.tsx?$)/i;

export function normalizeRepoRelativePath(workspaceDir: string, relativePath: string): string {
  if (!relativePath || relativePath.includes('\0') || path.isAbsolute(relativePath)) {
    throw new ToolPolicyDeniedError(`Invalid patch path "${relativePath}"`);
  }
  const resolvedBase = path.resolve(workspaceDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  const rel = path.relative(resolvedBase, resolvedTarget).replace(/\\/g, '/');

  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new ToolPolicyDeniedError(`Patch path traversal blocked: "${relativePath}"`);
  }
  return rel;
}

/**
 * Enforces in code that the agent never edits or deletes existing tests,
 * CI workflows, or compliance business rules.
 */
export function assertAllowedPatchTarget(
  workspaceDir: string,
  relativePath: string,
  mode: 'regression_test' | 'source_patch',
): string {
  const rel = normalizeRepoRelativePath(workspaceDir, relativePath);

  if (PROTECTED_PATTERNS.some((pattern) => pattern.test(rel))) {
    throw new ToolPolicyDeniedError(`Editing protected CI/config/compliance file is forbidden: "${rel}"`);
  }

  const fullPath = path.resolve(workspaceDir, rel);
  if (mode === 'regression_test') {
    if (!/^src\/regressions\/[a-z0-9_-]+\.regression\.test\.ts$/i.test(rel)) {
      throw new ToolPolicyDeniedError(
        `Regression test must be placed under src/regressions/<name>.regression.test.ts (got "${rel}")`,
      );
    }
    if (fs.existsSync(fullPath)) {
      throw new ToolPolicyDeniedError(`Cannot overwrite existing test file "${rel}"`);
    }
    return rel;
  }

  if (TEST_FILE_PATTERN.test(rel)) {
    throw new ToolPolicyDeniedError(`Source patch cannot modify test file "${rel}"`);
  }

  return rel;
}

/**
 * Inspects `git status --porcelain` lines to ensure no protected files or existing
 * tests were modified or deleted.
 */
export function assertGitWorkingTreeAllowed(
  porcelainLines: readonly string[],
  existingHeadTestFiles: ReadonlySet<string>,
): void {
  for (const line of porcelainLines) {
    if (!line.trim()) continue;
    const statusCode = line.slice(0, 2);
    const filePath = line.slice(3).trim().replace(/\\/g, '/');

    if (statusCode.includes('D')) {
      throw new ToolPolicyDeniedError(`Deleting repository files is forbidden: "${filePath}"`);
    }
    if (PROTECTED_PATTERNS.some((pattern) => pattern.test(filePath))) {
      throw new ToolPolicyDeniedError(`Protected file touched in working tree: "${filePath}"`);
    }
    if (existingHeadTestFiles.has(filePath)) {
      throw new ToolPolicyDeniedError(`Existing test file cannot be modified: "${filePath}"`);
    }
  }
}
