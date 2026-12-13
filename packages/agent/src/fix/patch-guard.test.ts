import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Octokit } from '@octokit/rest';
import { describe, expect, it } from 'vitest';
import { ToolPolicyDeniedError } from '../tools/types.js';
import { createOctokitPrService } from './github-pr.js';
import { assertAllowedPatchTarget } from './patch-guard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sandboxRoot = path.resolve(__dirname, '../../../../resolveai-sandbox');

describe('patch-guard and idempotent PR client', () => {
  it('blocks edits to existing tests, CI files, and compliance rules', () => {
    expect(() =>
      assertAllowedPatchTarget(sandboxRoot, 'src/app.test.ts', 'regression_test'),
    ).toThrow(ToolPolicyDeniedError);
    expect(() =>
      assertAllowedPatchTarget(sandboxRoot, '.github/workflows/ci.yml', 'source_patch'),
    ).toThrow(ToolPolicyDeniedError);
    expect(() =>
      assertAllowedPatchTarget(sandboxRoot, 'docs/BUSINESS_RULES.md', 'source_patch'),
    ).toThrow(ToolPolicyDeniedError);
    expect(() =>
      assertAllowedPatchTarget(sandboxRoot, 'config/calling-rules.json', 'source_patch'),
    ).toThrow(ToolPolicyDeniedError);
  });

  it('creates PR idempotently without duplicate PRs', async () => {
    const openPrs: Array<{ number: number; html_url: string; head: string; title: string; body: string }> =
      [];
    const fakeOctokit = {
      rest: {
        pulls: {
          list: async ({ head }: { head: string }) => ({
            data: openPrs.filter((p) => p.head === head),
          }),
          create: async ({ title, body, head }: { title: string; body: string; head: string }) => {
            const pr = {
              number: 42,
              html_url: 'https://github.com/example/resolveai-sandbox/pull/42',
              head: `example:${head}`,
              title,
              body,
            };
            openPrs.push(pr);
            return { data: pr };
          },
          update: async ({
            pull_number,
            title,
            body,
          }: {
            pull_number: number;
            title: string;
            body: string;
          }) => {
            const found = openPrs.find((p) => p.number === pull_number);
            if (found) {
              found.title = title;
              found.body = body;
            }
            return { data: found };
          },
        },
      },
    } as unknown as Octokit;

    const prService = createOctokitPrService(
      {
        GITHUB_TOKEN: 'ghp_fine_grained_test',
        GITHUB_SANDBOX_OWNER: 'example',
        GITHUB_SANDBOX_REPO: 'resolveai-sandbox',
        GITHUB_SANDBOX_BASE_BRANCH: 'main',
      },
      fakeOctokit,
    );

    const first = await prService.ensurePullRequest({
      branchName: 'resolveai/case-11111111',
      title: 'fix: dashboard dedup',
      body: 'Initial body',
    });
    const second = await prService.ensurePullRequest({
      branchName: 'resolveai/case-11111111',
      title: 'fix: dashboard dedup',
      body: 'Updated body',
    });

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.prNumber).toBe(first.prNumber);
    expect(openPrs).toHaveLength(1);
  });
});
