import {
  fixPatchModelOutputSchema,
  fixRegressionTestModelOutputSchema,
  fixRevisionModelOutputSchema,
  type CaseFileSummary,
  type InvestigationConclusionModelOutput,
} from '@resolveai/shared';
import { formatPullRequestBody } from '../fix/github-pr.js';
import { createThrowawayWorkspace } from '../fix/workspace-manager.js';
import { buildBoundedCaseFilePrompt } from '../knowledge/case-file-builder.js';
import {
  FIX_PATCH_SYSTEM_PROMPT,
  FIX_REGRESSION_SYSTEM_PROMPT,
  FIX_REVISION_SYSTEM_PROMPT,
} from '../prompts/fix.prompt.js';
import { escalateFixFailure, type FixNodeOutcome } from './fix-escalation.js';
import type { CaseAgentRuntime } from './runtime.js';

export type { FixNodeOutcome } from './fix-escalation.js';

export async function runFixNode(
  runtime: CaseAgentRuntime,
  input: {
    caseId: string;
    caseFile: CaseFileSummary;
    investigation?: InvestigationConclusionModelOutput | null;
    requestId?: string | null;
  },
): Promise<FixNodeOutcome> {
  const fixCfg = runtime.fixRunner;
  if (!fixCfg) {
    throw new Error('FixRunnerConfig is required to run fix node');
  }

  const maxAttempts = Math.min(Math.max(1, fixCfg.maxAttempts), 2);
  const workspaceFactory = fixCfg.createWorkspace ?? createThrowawayWorkspace;
  const workspace = await workspaceFactory(fixCfg.sandboxRootPath, input.caseId);

  const steps: string[] = [`Cloned sandbox into throwaway workspace on branch ${workspace.branchName}`];
  const attemptedDiffs: string[] = [];
  const wrongAssumptions: string[] = [];
  let lastTestOutput = '';

  try {
    const regPrompt = [
      buildBoundedCaseFilePrompt(input.caseFile),
      `Root cause: ${input.investigation?.rootCause ?? input.caseFile.description}`,
    ].join('\n\n');

    const regPlan = await runtime.llm.generateStructured({
      tier: 'strong',
      systemPrompt: FIX_REGRESSION_SYSTEM_PROMPT,
      userPrompt: regPrompt,
      schema: fixRegressionTestModelOutputSchema,
      caseId: input.caseId,
    });

    const regressionRelPath = await workspace.writeRegressionTest(
      regPlan.data.testFilePath,
      regPlan.data.testContent,
    );
    steps.push(`Wrote failing regression test: ${regressionRelPath}`);

    const baselineRun = await fixCfg.runTests(workspace.workspaceDir);
    lastTestOutput = baselineRun.output;
    if (baselineRun.passed) {
      wrongAssumptions.push('Proposed regression test passed on unpatched code and did not reproduce the bug.');
      steps.push('Baseline test run unexpectedly passed; aborting patch and escalating.');
      return escalateFixFailure(runtime, {
        caseId: input.caseId,
        caseFile: input.caseFile,
        investigation: input.investigation,
        steps,
        attemptedDiffs,
        lastTestOutput,
        wrongAssumptions,
        attempts: 0,
        branchName: workspace.branchName,
        requestId: input.requestId,
      });
    }
    steps.push('Confirmed regression test fails on unpatched code.');

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      let targetFile: string;
      let updatedContent: string;
      let riskAssessment: string;

      if (attempt === 1) {
        const patchRes = await runtime.llm.generateStructured({
          tier: 'strong',
          systemPrompt: FIX_PATCH_SYSTEM_PROMPT,
          userPrompt: [
            buildBoundedCaseFilePrompt(input.caseFile),
            `Root cause: ${input.investigation?.rootCause ?? ''}`,
            `Failing test output:\n${lastTestOutput.slice(0, 2000)}`,
          ].join('\n\n'),
          schema: fixPatchModelOutputSchema,
          caseId: input.caseId,
        });
        targetFile = patchRes.data.targetFile;
        updatedContent = patchRes.data.updatedContent;
        riskAssessment = patchRes.data.riskAssessment;
      } else {
        const revRes = await runtime.llm.generateStructured({
          tier: 'strong',
          systemPrompt: FIX_REVISION_SYSTEM_PROMPT,
          userPrompt: [
            buildBoundedCaseFilePrompt(input.caseFile),
            `Prior diff:\n${attemptedDiffs.at(-1) ?? ''}`,
            `Failing test output:\n${lastTestOutput.slice(0, 2000)}`,
          ].join('\n\n'),
          schema: fixRevisionModelOutputSchema,
          caseId: input.caseId,
        });
        wrongAssumptions.push(revRes.data.wrongAssumption);
        steps.push(`Attempt ${attempt} revised hypothesis: ${revRes.data.revisedHypothesis}`);
        await runtime.persistence.recordHypotheses?.(input.caseId, [
          { statement: revRes.data.revisedHypothesis, status: 'testing', confidence: 0.6 },
        ]);
        targetFile = revRes.data.targetFile;
        updatedContent = revRes.data.updatedContent;
        riskAssessment = revRes.data.riskAssessment;
      }

      await workspace.applySourcePatch(targetFile, updatedContent);
      const diff = await workspace.getUnifiedDiff();
      attemptedDiffs.push(diff);
      steps.push(`Attempt ${attempt} patched ${targetFile}`);

      const testRun = await fixCfg.runTests(workspace.workspaceDir);
      lastTestOutput = testRun.output;

      if (testRun.passed) {
        steps.push(`Attempt ${attempt} passed isolated test suite (${testRun.isolationMode}).`);
        const remotePushUrl = fixCfg.githubPr?.getRemotePushUrl();
        await workspace.commitAndPush(`fix: resolve ${input.caseId.slice(0, 8)}`, remotePushUrl);

        let prNumber: number | undefined;
        let prUrl: string | undefined;
        if (fixCfg.githubPr) {
          const pr = await fixCfg.githubPr.ensurePullRequest({
            branchName: workspace.branchName,
            title: `fix(${input.caseId.slice(0, 8)}): ${input.caseFile.title}`,
            body: formatPullRequestBody({
              caseId: input.caseId,
              rootCause: input.investigation?.rootCause ?? input.caseFile.description,
              evidenceIds: input.investigation?.citedEvidenceIds ?? [],
              diffSummary: diff,
              testOutput: testRun.output,
              riskAssessment,
            }),
          });
          prNumber = pr.prNumber;
          prUrl = pr.prUrl;

          await runtime.persistence.recordTicket?.({
            caseId: input.caseId,
            externalId: String(pr.prNumber),
            externalUrl: pr.prUrl,
            title: `PR #${pr.prNumber}: ${input.caseFile.title}`,
            description: input.investigation?.rootCause ?? input.caseFile.description,
            requestId: input.requestId,
          });
        }

        await runtime.persistence.saveProposal?.({
          caseId: input.caseId,
          faultFilePath: targetFile,
          faultSummary: input.investigation?.faultSummary ?? input.investigation?.rootCause ?? input.caseFile.description,
          proposedSolution: input.investigation?.proposedSolution ?? `Applied minimal verified patch to ${targetFile}`,
          proposedCode: updatedContent,
          unifiedDiff: diff,
          riskAssessment,
          testOutput: testRun.output,
          testsPassed: true,
          status: prNumber ? 'pr_opened' : 'verified',
          prNumber: prNumber ?? null,
          prUrl: prUrl ?? null,
          actorRole: 'agent',
          requestId: input.requestId,
        });

        await runtime.persistence.appendAgentMessage?.({
          caseId: input.caseId,
          content: prUrl
            ? `Isolated tests passed. Opened PR #${prNumber} for human review: ${prUrl}`
            : `Isolated tests passed on branch ${workspace.branchName}; ready for PR review.`,
          requestId: input.requestId,
        });

        await runtime.persistence.transitionCaseState({
          caseId: input.caseId,
          toState: 'awaiting_approval',
          reason: prUrl ? `PR #${prNumber} opened for human review` : 'Fix verified in isolation',
          requestId: input.requestId,
        });

        return {
          outcome: 'pr_opened',
          attempts: attempt,
          branchName: workspace.branchName,
          prNumber,
          prUrl,
        };
      }

      steps.push(`Attempt ${attempt} failed tests.`);
      await runtime.persistence.addEvidence?.({
        caseId: input.caseId,
        sourceType: 'test_runner',
        sourceRef: `fix-attempt-${attempt}`,
        title: `Failed fix attempt ${attempt}`,
        summary: testRun.output.slice(0, 220) || 'Test suite failed',
        content: testRun.output.slice(0, 4000),
        collectedBy: 'agent',
        requestId: input.requestId,
      });
      await workspace.resetSourcePatches(regressionRelPath);
    }

    return escalateFixFailure(runtime, {
      caseId: input.caseId,
      caseFile: input.caseFile,
      investigation: input.investigation,
      steps,
      attemptedDiffs,
      lastTestOutput,
      wrongAssumptions,
      attempts: maxAttempts,
      branchName: workspace.branchName,
      requestId: input.requestId,
    });
  } finally {
    workspace.cleanup();
  }
}
