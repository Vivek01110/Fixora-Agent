# Architecture Decision Records (ADR)

This log records technical choices, trade-offs, and rejected alternatives across phases.

---

## ADR-001: pnpm Workspaces Over Single Package or Turborepo (Phase 0)

- **Context**: The platform separates `api`, `web`, `worker`, `shared`, `db`, and `agent` packages with strict dependency rules (`apps/*` may import `packages/*`; `packages/*` never import `apps/*`).
- **Decision**: Use `pnpm` workspaces with TypeScript project references and ESLint `no-restricted-imports` rules enforcing boundary constraints.
- **Rejected Options**:
  - *Single monolithic package*: mixes browser and Node dependencies and makes boundary enforcement difficult.
  - *Turborepo/Nx in Phase 0*: adds orchestration overhead before build times warrant remote/task caching. Can be added later without restructuring workspaces.

## ADR-002: PostgreSQL + pgvector + pg-boss Instead of Redis + BullMQ (Phase 0)

- **Context**: The system needs relational persistence, vector similarity search, LangGraph checkpointing, and durable background jobs.
- **Decision**: Standardize on PostgreSQL 16 with `pgvector`, Drizzle ORM, and `pg-boss` for background job queues.
- **Rejected Options**:
  - *Redis + BullMQ*: introduces an extra stateful broker and violates the project stack constraint against Redis.
  - *Raw SQL scattered across services*: rejected in favor of isolating all SQL inside `packages/db/src/repositories`.

## ADR-003: Zod-Validated Environment & Contracts in `@resolveai/shared` (Phase 0)

- **Context**: API, worker, web, and db packages all share environment schemas, health contracts, and error structures.
- **Decision**: Centralize Zod schemas (`env.schema.ts`, `health.schema.ts`, `worker.schema.ts`), typed `AppError` classes, and a structured `pino` JSON logger (always including `request_id` and `case_id`) in `@resolveai/shared`.
- **Rejected Options**:
  - *Per-app `process.env` reads*: fails late at runtime instead of failing fast on boot.
  - *`console.log` text logs*: hard to correlate across API and worker or filter by `case_id`.

## ADR-004: Nginx Reverse Proxy in Containerized Web + Vite Proxy in Dev (Phase 0)

- **Context**: The React app calls `/api/v1/*` without hardcoding backend origins in client code.
- **Decision**: Use Vite's `server.proxy` in local development (`VITE_API_TARGET`) and Nginx `/api/` upstream pass-through in the Docker web container.
- **Rejected Options**:
  - *Baking `http://localhost:4000` into frontend fetches*: breaks container networking and environment portability.

---

## ADR-005: httpOnly JWT Cookies + argon2id Password Hashing (Phase 1)

- **Context**: The web client and API communicate over same-origin `/api/v1` (Vite proxy in dev, Nginx in Docker). Tokens stored in `localStorage` are vulnerable to XSS exfiltration.
- **Decision**: Issue signed JWTs in `httpOnly`, `sameSite: 'lax'` cookies (`secure` in production) and hash passwords with `argon2id`.
- **Rejected Options**:
  - *Bearer tokens in `localStorage`*: unnecessarily increases XSS impact.
  - *Server-side session table in Phase 1*: adds DB lookup overhead per request; stateless signed JWTs with short expiry plus active-user checks on `/me` keep Phase 1 simple while preserving role claims.

## ADR-006: Code-Enforced Transition Table & RBAC Permission Matrix (Phase 1)

- **Context**: Agent rule #1 states *"The model proposes; code decides. Roles, approvals, state changes and budgets are enforced in code, not in prompts."*
- **Decision**: Define `CASE_TRANSITIONS` and `ROLE_PERMISSIONS` in `@resolveai/shared`, enforce roles/permissions in Express middleware (`requireRole`, `requirePermission`), enforce requester ownership scoping in `CasesService`/`CasesRepository`, and validate transitions inside a database transaction.
- **Rejected Options**:
  - *Ad-hoc `if` checks scattered in controllers*: prone to drift between endpoints and hard to audit.

## ADR-007: Dual-Layer Append-Only Immutability for `audit_events` and `decisions` (Phase 1)

- **Context**: Audit history and decision records must never be silently overwritten or deleted.
- **Decision**: Omit update/delete methods from `AuditEventsRepository` AND enforce `BEFORE UPDATE OR DELETE` PostgreSQL triggers (`prevent_append_only_mutation()`) on `audit_events` and `decisions` in migration `0001_phase1_core_schema.sql`.
- **Rejected Options**:
  - *Application-only convention*: would still allow accidental Drizzle updates or direct SQL mutations.

---

## ADR-008: Separate `resolveai-sandbox` Repo & Isolated Hidden Acceptance Tests (Phase 2)

- **Context**: Evaluating autonomous bug investigation and PRD generation requires a realistic target system with planted issues, business rules, and logs without leaking acceptance criteria into the target repo.
- **Decision**: Create `resolveai-sandbox` as a sibling Git repository with its own Postgres schema, seed/reset scripts, non-spoiler baseline tests, and `sandbox_reader` read-only role, while storing hidden acceptance tests strictly inside `Fixora-Agent/evals/hidden-tests/`.
- **Rejected Options**:
  - *Embedding sandbox tests for planted bugs inside `resolveai-sandbox`*: would allow an investigation agent reading the target repository to copy or overfit to the hidden assertions.

---

## ADR-009: Provider-Neutral LLM Adapter & Postgres LISTEN/NOTIFY SSE (Phase 3)

- **Context**: The agent needs two env-configured model tiers (`small` for classification/extraction, `strong` for intake reasoning), deterministic testability without network keys, and live UI updates when the background worker finishes a LangGraph turn.
- **Decision**: Implement `ResilientLlmClient` in `packages/agent/src/llm/` wrapping `RawLlmTransport` (`HttpLlmTransport` for OpenAI/Anthropic/Gemini and `FakeLlmTransport` for tests/offline dev) with Zod validation, bounded retries, timeouts, and token/cost logging; use PostgreSQL `LISTEN/NOTIFY` (`case_updates`) bridged to `/api/v1/cases/:id/events` SSE.
- **Rejected Options**:
  - *Hardcoding a single LLM vendor SDK*: hinders swapping small/strong providers by env.
  - *Adding Redis Pub/Sub for SSE*: violates the no-Redis stack constraint when PostgreSQL `LISTEN/NOTIFY` works across `worker` and `api` with zero extra infrastructure.

---

## ADR-010: Single-Chokepoint ToolGateway, Read-Only Sandbox Guards & PII Redaction (Phase 4)

- **Context**: Autonomous investigation requires inspecting sandbox logs, docs, config, code, GET APIs, and Postgres rows without leaking PII, executing writes, exhausting token/call budgets, or obeying prompt-injection strings embedded in external data.
- **Decision**: Route every tool invocation through `ToolGateway` (`allow` / `require_approval` / `deny`, per-case call & token budgets, recursive phone/email/name redaction, and mandatory `tool_calls` + `audit_events` logging), enforce path boundaries in `resolveSafeSandboxPath`, restrict `query_database` to a single `SELECT` inside `BEGIN READ ONLY` on `sandbox_reader`, wrap all tool outputs in `<untrusted_data>`, and protect compliance rules in code so `investigate.node` can only explain them or open an `approvals` change request.
- **Rejected Options**:
  - *Allowing direct tool execution from nodes without a central gateway*: risks bypassing budget, redaction, or audit logging.
  - *Relying solely on system prompts to prevent writes or compliance rule edits*: violates Agent Rule #1 (*"The model proposes; code decides"*).

---

## ADR-011: Throwaway Sandbox Clones, Container Runner & 2-Attempt Escalation (Phase 5)

- **Context**: Autonomous code fixes must never mutate the working repo, weaken existing tests/compliance rules, leak host secrets during test execution, or loop indefinitely when fixes fail.
- **Decision**: Clone `resolveai-sandbox` into a disposable temp workspace per case (`resolveai/case-<shortId>`), enforce immutable-path guards in `patch-guard.ts` + `git status --porcelain`, run Vitest inside an offline `--network=none` container (`Dockerfile.runner`, or env-scrubbed `local` fallback documented in `LIMITATIONS.md`), cap retries at 2 with mandatory `wrongAssumption` + `revisedHypothesis` revision, open PRs idempotently via `Octokit` without merge capability, and escalate with a full report on failure.
- **Rejected Options**:
  - *Running tests in the main workspace or passing host `.env`*: risks secret leakage and dirty workspace cross-talk.
  - *Allowing unlimited retries or test edits*: risks masking real defects or spinning budgets endlessly.

---

## ADR-012: LangGraph `interrupt()` Approval Pause & Conflict-Blocked Ticket Generation (Phase 6)

- **Context**: Product requirements require structured discovery (including non-AI alternatives and strict `'unknown'` discipline for unmeasured metrics), preservation of contradictory stakeholder positions without silently overwriting either, and human approval before engineering tickets exist.
- **Decision**: Model stakeholder contradictions in `case_conflicts`, block `ApprovalsRepository.decideApproval('approve')` and `TicketsRepository.createApprovedEngineeringTickets` with `ConflictError` while any conflict is open, and use LangGraph's `interrupt()` inside `await_prd_approval` (resumed via `Command({ resume })` from the worker) so no engineering ticket is created without an explicit `approved` approval record.
- **Rejected Options**:
  - *Polling or overwriting conflicting requirements*: violates Assignment Scenario 4 and Agent Rule #4.
  - *Generating engineering tickets eagerly in draft state*: risks unauthorized work entering engineering queues prior to stakeholder sign-off.

---

## ADR-013: Idempotent pg-boss Sweeps, Hybrid Knowledge Ranking & Recurrence vs Duplicate Guard (Phase 7)

- **Context**: Ownership requires timely stakeholder follow-ups, escalations after limits, requester verification/reopening with preserved history, hybrid retrieval over docs/PRDs/corrections, and accurate duplicate detection without conflating closed-case regressions as duplicates.
- **Decision**: Enforce unique `idempotency_key` constraints on `follow_ups` and `notifications`, store simulated demo clock offsets in `simulation_state` so `POST /api/v1/demo/advance-time` deterministically triggers pg-boss sweep logic, combine pgvector cosine similarity with PostgreSQL `ts_rank_cd` weighting `is_approved` + recency while surfacing `disputed` items separately, and enforce in `DuplicatesRepository` + `runDuplicateCheckNode` that cases with `state === 'closed'` are treated as regressions rather than duplicates.
- **Rejected Options**:
  - *Time-sleeping in tests or wall-clock-only delays*: makes stale-approval and SLA escalation demos flaky and slow.
  - *Silently overwriting outdated/conflicting rules*: hides rule contradictions instead of surfacing them to human owners.

---

## ADR-014: Role-Tailored Requester UX & Engineer Editable Code Proposals

- **Context**: Non-technical requesters only need follow-up questions with guided quick replies, conversation, and resolution confirmation rather than internal classification, gateway logs, or agent internals. Engineers need clarified requirements plus concrete fault file paths, proposed fixes, diffs, and the ability to tweak the proposed code safely.
- **Decision**: Persist LLM-suggested contextual quick-reply options in `messages.metadata.suggestedReplies`, store append-only fault diagnoses and solution diffs in `case_proposals` (via `ProposalsRepository`), branch `CaseDetailPage` in React by `currentUser.role === 'requester'` into `RequesterCaseView` vs staff `BugSolutionProposalCard`, and route engineer code edits through `POST /api/v1/cases/:id/proposals/apply` executing `applyEngineerProposalPatch` inside throwaway clones with protected-path guards and isolated test verification.
- **Rejected Options**:
  - *Single generic detail layout hiding only one card*: leaves requesters overwhelmed by gateway logs, hypotheses, PRDs, and classification overrides.
  - *Direct editing of the live sandbox workspace without isolated testing*: bypasses patch-guard rules and fails to verify regressions before updating proposals or PRs.

---

## ADR-015: Persistent SSE Multiplexer, Deduplicated Detail Bundle & Low-Latency Intake Tier

- **Context**: Against remote PostgreSQL (2.2s cold TLS connect, 245ms RTT) and Gemini thinking defaults (~2.85s+), opening cases and answering follow-up questions incurred cumulative multi-second delays across per-SSE Postgres connections, duplicate detail queries (~26 queries per load), serial row inserts, 2s `pg-boss` polling, and `strong` model thinking overhead on simple intake triage.
- **Decision**:
  - Maintain one shared persistent `LISTEN case_updates` connection per API process (`warmCaseUpdatesListener` + subscriber map in `case-events.repository.ts`), tune `pg.Pool` (`max: 6`, `keepAlive: true`) with startup warmup (`PgBoss max: 3`, checkpointer `max: 4`) to avoid Supabase TLS connection exhaustion, and consolidate `GET /cases/:id` + `buildCaseFile` into a single Postgres JSON-aggregation query (`querySingleRoundtripBundle`).
  - Batch `case_facts` and `open_questions` inserts in `recordIntakeTurn` and resolve prior open questions to `'answered'` once sufficiency is reached.
  - Route `runIntakeNode` to `tier: 'small'` with minimal Gemini thinking config, skip redundant post-intake `buildCaseFile` when `!isSufficient`, parallelize `classify` duplicate/knowledge reads, set `pg-boss` `pollingIntervalSeconds: 0.4` with per-case-serialized batch concurrency, and add optimistic requester replies plus immediate SSE catch-up invalidation.
- **Rejected Options**:
  - *In-memory cache-only bypass or polling every 250ms in browser*: weakens cross-process worker consistency or adds steady Postgres load compared to persistent `LISTEN/NOTIFY`.
  - *Running agent graph synchronously inside Express HTTP handlers*: violates process separation (`apps/api` vs `apps/worker`) and LangGraph checkpoint durability.
