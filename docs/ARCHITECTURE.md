# ResolveAI Architecture

> Skeleton created in Phase 0. Detailed domain flows, LangGraph state machines, tool gateway policies, and sandbox integration diagrams will be added in Phases 1–4.

## Phase 0 Component Overview

- **Web (`apps/web`)**: React + Vite SPA with React Router, TanStack Query, Tailwind CSS, and shadcn/ui components. Proxies `/api` requests to the API service.
- **API (`apps/api`)**: Express application following `routes -> controllers -> services -> repositories` layering, with Helmet, CORS, rate limiting, `X-Request-Id` correlation, structured JSON logging, and centralized error handling.
- **Worker (`apps/worker`)**: `pg-boss` consumer connected to PostgreSQL for durable background jobs (`ping_worker` in Phase 0).
- **Database (`packages/db`)**: PostgreSQL 16 + `pgvector` extension, Drizzle ORM client, migrations, and repository layer (all SQL isolated here).
- **Shared (`packages/shared`)**: Zod schemas, env validation, error types, constants, and structured logger factory.
- **Agent (`packages/agent`)**: Package boundary prepared for LangGraph.js graphs, nodes, tool gateway, tools, LLM wrappers, prompts, and knowledge modules.
