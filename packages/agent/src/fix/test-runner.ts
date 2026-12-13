import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { FixRunnerEnv } from '@resolveai/shared';

const execFileAsync = promisify(execFile);

export interface SandboxTestRunResult {
  passed: boolean;
  exitCode: number;
  output: string;
  isolationMode: 'docker' | 'local';
}

export type RunSandboxTestsFn = (workspaceDir: string) => Promise<SandboxTestRunResult>;

/**
 * Executes sandbox tests inside an isolated no-network, no-secret container when
 * `SANDBOX_TEST_RUNNER_MODE=docker`, or an env-scrubbed subprocess in `local` mode.
 */
export function createSandboxTestRunner(
  env: Pick<
    FixRunnerEnv,
    'SANDBOX_TEST_RUNNER_MODE' | 'SANDBOX_TEST_RUNNER_IMAGE' | 'SANDBOX_TEST_TIMEOUT_MS'
  >,
): RunSandboxTestsFn {
  return async (workspaceDir: string): Promise<SandboxTestRunResult> => {
    const mode = env.SANDBOX_TEST_RUNNER_MODE;

    try {
      if (mode === 'docker') {
        const args = [
          'run',
          '--rm',
          '--network=none',
          '--memory=512m',
          '--cpus=1',
          '--pids-limit=64',
          '--cap-drop=ALL',
          '--security-opt=no-new-privileges',
          '-v',
          `${workspaceDir}:/workspace:rw`,
          '-w',
          '/workspace',
          env.SANDBOX_TEST_RUNNER_IMAGE,
          'vitest',
          'run',
        ];
        const { stdout, stderr } = await execFileAsync('docker', args, {
          timeout: env.SANDBOX_TEST_TIMEOUT_MS,
          env: { PATH: process.env.PATH ?? '' },
        });
        return {
          passed: true,
          exitCode: 0,
          output: `${stdout}\n${stderr}`.trim(),
          isolationMode: 'docker',
        };
      }

      const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      const { stdout, stderr } = await execFileAsync(cmd, ['vitest', 'run'], {
        cwd: workspaceDir,
        timeout: env.SANDBOX_TEST_TIMEOUT_MS,
        // Scrub secrets explicitly: never pass DATABASE_URL, GITHUB_TOKEN, JWT_SECRET, or LLM_API_KEY
        env: {
          PATH: process.env.PATH ?? '',
          NODE_ENV: 'test',
        },
      });
      return {
        passed: true,
        exitCode: 0,
        output: `${stdout}\n${stderr}`.trim(),
        isolationMode: 'local',
      };
    } catch (error) {
      const execErr = error as { code?: number | string; stdout?: string; stderr?: string; message?: string };
      return {
        passed: false,
        exitCode: typeof execErr.code === 'number' ? execErr.code : 1,
        output: [execErr.stdout, execErr.stderr, execErr.message].filter(Boolean).join('\n').trim(),
        isolationMode: mode,
      };
    }
  };
}
