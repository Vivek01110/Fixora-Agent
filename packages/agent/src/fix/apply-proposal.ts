import type { FixRunnerEnv } from '@resolveai/shared';
import { createOctokitPrService, formatPullRequestBody } from './github-pr.js';
import { createSandboxTestRunner, type RunSandboxTestsFn } from './test-runner.js';
import { createThrowawayWorkspace, type ThrowawayWorkspace } from './workspace-manager.js';

export interface ApplyProposalResult {
  targetFile: string;
  unifiedDiff: string;
  testOutput: string;
  testsPassed: boolean;
  branchName: string;
  prNumber: number | null;
  prUrl: string | null;
}

/**
 * Clones the sandbox into a throwaway workspace, applies an engineer's edited
 * source patch (enforcing patch-guard protections), runs the isolated test suite,
 * and opens/updates a PR if tests pass and GitHub credentials are configured.
 */
export async function applyEngineerProposalPatch(input: {
  caseId: string;
  caseTitle: string;
  faultSummary: string;
  targetFile: string;
  updatedContent: string;
  note?: string;
  fixEnv: FixRunnerEnv & { SANDBOX_ROOT_PATH: string };
  runTestsOverride?: RunSandboxTestsFn;
  createWorkspaceOverride?: (sourceRepoPath: string, caseId: string) => Promise<ThrowawayWorkspace>;
}): Promise<ApplyProposalResult> {
  const workspaceFactory = input.createWorkspaceOverride ?? createThrowawayWorkspace;
  const workspace = await workspaceFactory(input.fixEnv.SANDBOX_ROOT_PATH, input.caseId);

  try {
    const safeRel = await workspace.applySourcePatch(input.targetFile, input.updatedContent);
    const unifiedDiff = await workspace.getUnifiedDiff();
    const runTests = input.runTestsOverride ?? createSandboxTestRunner(input.fixEnv);
    const testRun = await runTests(workspace.workspaceDir);

    let prNumber: number | null = null;
    let prUrl: string | null = null;

    if (testRun.passed && input.fixEnv.GITHUB_TOKEN && input.fixEnv.GITHUB_SANDBOX_OWNER) {
      const githubPr = createOctokitPrService(input.fixEnv);
      await workspace.commitAndPush(
        `fix(${input.caseId.slice(0, 8)}): engineer-reviewed patch for ${safeRel}`,
        githubPr.getRemotePushUrl(),
      );
      const pr = await githubPr.ensurePullRequest({
        branchName: workspace.branchName,
        title: `fix(${input.caseId.slice(0, 8)}): ${input.caseTitle}`,
        body: formatPullRequestBody({
          caseId: input.caseId,
          rootCause: input.faultSummary,
          evidenceIds: [],
          diffSummary: unifiedDiff,
          testOutput: testRun.output,
          riskAssessment: input.note ?? 'Reviewed and adjusted by engineer.',
        }),
      });
      prNumber = pr.prNumber;
      prUrl = pr.prUrl;
    }

    return {
      targetFile: safeRel,
      unifiedDiff,
      testOutput: testRun.output,
      testsPassed: testRun.passed,
      branchName: workspace.branchName,
      prNumber,
      prUrl,
    };
  } finally {
    workspace.cleanup();
  }
}
