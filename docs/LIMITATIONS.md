# Known Limitations

## Phase 0–4 Scope Boundaries

- PRD authoring, ticket follow-ups, knowledge-base vector indexing, and evaluation runner reports are deferred to later phases.
- Evaluation runs and live Docker Compose integration depend on npm registry access and a host Docker/PostgreSQL environment.

## Isolated Test Runner (`SANDBOX_TEST_RUNNER_MODE`)

- **Strong isolation (`docker`, recommended)**: Runs sandbox tests inside `resolveai-sandbox-runner:latest` (`Dockerfile.runner` with pre-installed `node_modules`) using `--network=none`, `--memory=512m`, `--cpus=1`, `--pids-limit=64`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, a per-run timeout (`SANDBOX_TEST_TIMEOUT_MS`), and zero host secret env vars.
- **Weaker fallback (`local`)**: When Docker is not installed or unavailable on the host (e.g. local Windows dev without Docker Desktop), `SANDBOX_TEST_RUNNER_MODE=local` executes `vitest` directly against the throwaway workspace with an explicitly scrubbed environment (`PATH` and `NODE_ENV=test` only, stripping `DATABASE_URL`, `JWT_SECRET`, `GITHUB_TOKEN`, and `LLM_API_KEY`) and a hard timeout. **This fallback does not provide network namespace, cgroup memory/CPU, or filesystem isolation.**

## GitHub Pull Requests & Branch Protection

- Automated PR creation requires a fine-grained GitHub Personal Access Token (`GITHUB_TOKEN`) restricted strictly to `resolveai-sandbox` (`Contents: Read & Write`, `Pull Requests: Read & Write`) and branch protection enabled on `main` requiring human review before merge.
- ResolveAI intentionally provides no merge API or tool (`No merging`).
