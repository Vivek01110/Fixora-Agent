import { Octokit } from '@octokit/rest';
import type { FixRunnerEnv } from '@resolveai/shared';

export interface CreateOrReusePrInput {
  branchName: string;
  title: string;
  body: string;
}

export interface PullRequestResult {
  prNumber: number;
  prUrl: string;
  created: boolean;
}

export interface GitHubPrService {
  ensurePullRequest: (input: CreateOrReusePrInput) => Promise<PullRequestResult>;
  getRemotePushUrl: () => string | undefined;
}

export interface PullRequestBodyParams {
  caseId: string;
  rootCause: string;
  evidenceIds: readonly string[];
  diffSummary: string;
  testOutput: string;
  riskAssessment: string;
}

export function formatPullRequestBody(params: PullRequestBodyParams): string {
  return [
    `## ResolveAI Autonomous Fix — Case \`${params.caseId}\``,
    '',
    '### Cause',
    params.rootCause,
    '',
    '### Stored Evidence IDs',
    params.evidenceIds.length > 0 ? params.evidenceIds.map((id) => `- \`${id}\``).join('\n') : '- None',
    '',
    '### Diff Summary',
    '```diff',
    params.diffSummary.slice(0, 3500),
    '```',
    '',
    '### Isolated Test Results',
    '```text',
    params.testOutput.slice(0, 2000),
    '```',
    '',
    '### Risk & Review Notes',
    params.riskAssessment,
    '',
    '_Human review required. ResolveAI never merges pull requests._',
  ].join('\n');
}

/**
 * Idempotent GitHub PR client backed by Octokit using a fine-grained token
 * limited to `resolveai-sandbox`. Never exposes or invokes merge operations.
 */
export function createOctokitPrService(
  env: Pick<FixRunnerEnv, 'GITHUB_TOKEN' | 'GITHUB_SANDBOX_OWNER' | 'GITHUB_SANDBOX_REPO' | 'GITHUB_SANDBOX_BASE_BRANCH'>,
  octokitOverride?: Octokit,
): GitHubPrService {
  const octokit = octokitOverride ?? new Octokit({ auth: env.GITHUB_TOKEN });
  const owner = env.GITHUB_SANDBOX_OWNER;
  const repo = env.GITHUB_SANDBOX_REPO;
  const base = env.GITHUB_SANDBOX_BASE_BRANCH;

  return {
    getRemotePushUrl: () => {
      if (!env.GITHUB_TOKEN || !owner) {
        return undefined;
      }
      return `https://x-access-token:${encodeURIComponent(env.GITHUB_TOKEN)}@github.com/${owner}/${repo}.git`;
    },

    ensurePullRequest: async (input) => {
      if (!owner || (!env.GITHUB_TOKEN && !octokitOverride)) {
        throw new Error('GITHUB_TOKEN and GITHUB_SANDBOX_OWNER are required to open a PR');
      }

      const existing = await octokit.rest.pulls.list({
        owner,
        repo,
        state: 'open',
        head: `${owner}:${input.branchName}`,
        base,
      });

      const found = existing.data[0];
      if (found) {
        await octokit.rest.pulls.update({
          owner,
          repo,
          pull_number: found.number,
          title: input.title,
          body: input.body,
        });
        return {
          prNumber: found.number,
          prUrl: found.html_url,
          created: false,
        };
      }

      const created = await octokit.rest.pulls.create({
        owner,
        repo,
        title: input.title,
        body: input.body,
        head: input.branchName,
        base,
      });

      return {
        prNumber: created.data.number,
        prUrl: created.data.html_url,
        created: true,
      };
    },
  };
}
