# ResolveAI

Autonomous AI Product & Engineering Platform. Users describe problems in plain language; ResolveAI gathers context, classifies requests, resolves bugs or drafts implementation-ready PRDs, and tracks them to verified closure.

> **Current Status**: Phase 0 — Project Foundation

## Architecture & Workspace Layout

```text
apps/
  api/        Express API server (/api/v1/health, request IDs, structured logs, helmet, rate limit)
  web/        React + Vite + Tailwind + shadcn/ui + TanStack Query frontend
  worker/     pg-boss background worker process
packages/
  shared/     Zod schemas, env validation, typed errors, structured logger, constants
  db/         PostgreSQL + Drizzle ORM + pgvector migrations and repositories
  agent/      LangGraph.js agent skeleton (implemented in Phase 2+)
evals/        Evaluation cases, hidden tests, runner, and reports (Phase 4+)
docs/         Assignment, architecture, decision log, evaluation, limitations
```

## Prerequisites

- Node.js >= 22 (LTS)
- pnpm >= 10 (`corepack enable`)
- Docker & Docker Compose (for one-command full-stack startup with Postgres + pgvector)

## Quick Start (One Command via Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```

Services:
- **Web**: `http://localhost:5173` (proxies `/api` to API)
- **API**: `http://localhost:4000/api/v1/health`
- **Database**: PostgreSQL 16 + `pgvector` on `localhost:5432`
- **Worker**: `pg-boss` worker running `ping_worker` startup and periodic verification jobs

## Local Development (Host Processes + DB Container)

```bash
pnpm install
docker compose up -d db
pnpm dev
```

## Scripts

| Script | Description |
| --- | --- |
| `pnpm dev` | Run `api`, `worker`, and `web` concurrently in watch mode |
| `pnpm stack:up` | Start `db`, `api`, `worker`, and `web` via Docker Compose |
| `pnpm stack:down` | Stop Docker Compose services |
| `pnpm typecheck` | Run TypeScript strict type checking across all workspaces |
| `pnpm lint` | Run ESLint across the repository |
| `pnpm format:check` | Check Prettier formatting |
| `pnpm test` | Run Vitest suites across workspaces |
| `pnpm build` | Build all packages and apps |

## Documentation

- [Assignment Specification](docs/ASSIGNMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Decisions Log](docs/DECISIONS.md)
- [Evaluation](docs/EVALUATION.md)
- [Known Limitations](docs/LIMITATIONS.md)
