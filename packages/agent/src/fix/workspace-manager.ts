import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { assertAllowedPatchTarget, assertGitWorkingTreeAllowed } from './patch-guard.js';

const execFileAsync = promisify(execFile);

export interface ThrowawayWorkspace {
  workspaceDir: string;
  branchName: string;
  writeRegressionTest: (relativePath: string, content: string) => Promise<string>;
  applySourcePatch: (relativePath: string, updatedContent: string) => Promise<string>;
  resetSourcePatches: (keepRegressionRelativePath?: string) => Promise<void>;
  getUnifiedDiff: () => Promise<string>;
  commitAndPush: (commitMessage: string, remotePushUrl?: string) => Promise<void>;
  cleanup: () => void;
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    env: {
      PATH: process.env.PATH ?? '',
      GIT_TERMINAL_PROMPT: '0',
    },
  });
  return stdout.trim();
}

export function buildFixBranchName(caseId: string): string {
  return `resolveai/case-${caseId.slice(0, 8).toLowerCase()}`;
}

export async function createThrowawayWorkspace(
  sourceRepoPath: string,
  caseId: string,
): Promise<ThrowawayWorkspace> {
  const resolvedSource = path.resolve(sourceRepoPath);
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), `resolveai-fix-${caseId.slice(0, 8)}-`));
  const workspaceDir = path.join(tempRoot, 'repo');
  const branchName = buildFixBranchName(caseId);

  await execFileAsync('git', ['clone', '--no-hardlinks', resolvedSource, workspaceDir], {
    env: { PATH: process.env.PATH ?? '', GIT_TERMINAL_PROMPT: '0' },
  });
  await runGit(workspaceDir, ['config', 'user.name', 'ResolveAI Bot']);
  await runGit(workspaceDir, ['config', 'user.email', 'resolveai-bot@local']);
  await runGit(workspaceDir, ['checkout', '-B', branchName]);

  const headFilesRaw = await runGit(workspaceDir, ['ls-files']);
  const existingTestFiles = new Set(
    headFilesRaw
      .split(/\r?\n/)
      .filter((f) => /(^|\/)(__tests__\/|tests\/|.*\.test\.tsx?$|.*\.spec\.tsx?$)/i.test(f)),
  );

  const assertCleanGuard = async (): Promise<void> => {
    const porcelain = await runGit(workspaceDir, ['status', '--porcelain']);
    assertGitWorkingTreeAllowed(porcelain.split(/\r?\n/), existingTestFiles);
  };

  return {
    workspaceDir,
    branchName,
    writeRegressionTest: async (relativePath, content) => {
      const safeRel = assertAllowedPatchTarget(workspaceDir, relativePath, 'regression_test');
      const target = path.resolve(workspaceDir, safeRel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, 'utf8');
      await assertCleanGuard();
      return safeRel;
    },
    applySourcePatch: async (relativePath, updatedContent) => {
      const safeRel = assertAllowedPatchTarget(workspaceDir, relativePath, 'source_patch');
      const target = path.resolve(workspaceDir, safeRel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, updatedContent, 'utf8');
      await assertCleanGuard();
      return safeRel;
    },
    resetSourcePatches: async (keepRegressionRelativePath) => {
      const statusOut = await runGit(workspaceDir, ['status', '--porcelain']);
      for (const line of statusOut.split(/\r?\n/)) {
        const file = line.slice(3).trim().replace(/\\/g, '/');
        if (!file || file === keepRegressionRelativePath) continue;
        await runGit(workspaceDir, ['checkout', '--', file]).catch(() => undefined);
      }
    },
    getUnifiedDiff: async () => {
      await runGit(workspaceDir, ['add', '-N', '.']).catch(() => undefined);
      return runGit(workspaceDir, ['diff', 'HEAD']);
    },
    commitAndPush: async (commitMessage, remotePushUrl) => {
      await assertCleanGuard();
      await runGit(workspaceDir, ['add', '-A']);
      const diffCached = await runGit(workspaceDir, ['diff', '--cached', '--name-only']);
      if (diffCached.length > 0) {
        await runGit(workspaceDir, ['commit', '-m', commitMessage]);
      }
      if (remotePushUrl) {
        await runGit(workspaceDir, ['push', '--force-with-lease', remotePushUrl, branchName]);
      }
    },
    cleanup: () => {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    },
  };
}
