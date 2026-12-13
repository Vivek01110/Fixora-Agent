import { Bot, CheckCircle2, FileText, Wrench } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCurrentUser } from '@/features/auth/hooks/useAuth';
import { HealthStatusCard } from '@/features/health/components/HealthStatusCard';

export function HomePage(): React.JSX.Element {
  const { data: user } = useCurrentUser();

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-lg border bg-card p-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge variant="success">Autonomous Agent Online</Badge>
            {user ? <Badge variant="outline">Signed in as {user.role}</Badge> : null}
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Autonomous AI Product &amp; Engineering Platform
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Describe any product issue, operational restriction, or feature goal in plain language.
            ResolveAI clarifies missing details, investigates sandbox evidence, proposes fixes or
            PRDs with stakeholder approvals, and follows work through verified closure.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/cases">
            <Button>{user ? 'Open Cases Workspace' : 'Open Cases'}</Button>
          </Link>
          {user ? (
            user.role === 'admin' ? (
              <Link to="/team">
                <Button variant="outline">Manage Team Accounts</Button>
              </Link>
            ) : null
          ) : (
            <>
              <Link to="/signup">
                <Button variant="outline">Create account</Button>
              </Link>
              <Link to="/login">
                <Button variant="ghost">Sign in</Button>
              </Link>
            </>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
              1. For Requesters
            </CardTitle>
            <CardDescription>Report in plain English — no template needed</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Open a case, answer the agent&apos;s focused follow-up questions in Case Chat, track
            real-time progress, and confirm or reopen delivered fixes.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wrench className="h-4 w-4 text-primary" aria-hidden="true" />
              2. For Engineers
            </CardTitle>
            <CardDescription>Evidence-first triage, tools &amp; isolated fixes</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Inspect tool-gateway logs, add evidence, trigger re-investigation or isolated regression
            fixes &amp; PRs, override labels, and update ticket blockers.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
              3. For PMs &amp; Approvers
            </CardTitle>
            <CardDescription>Structured PRDs, conflict checks &amp; sign-off</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Review versioned PRDs with non-AI alternatives, resolve contradictory stakeholder rules
            side by side, and approve before engineering tickets are generated.
          </CardContent>
        </Card>
      </section>

      <HealthStatusCard />

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
              API Gateway &amp; Guardrails
            </CardTitle>
            <CardDescription>Express + Zod + RBAC + Audit Trail</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Proxied via <code className="rounded bg-muted px-1 py-0.5">/api/v1</code> with
            httpOnly cookies, correlation IDs, and append-only decision/audit logs.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Database &amp; Vectors</CardTitle>
            <CardDescription>PostgreSQL 16 + Drizzle + pgvector</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Stores case memory, semantic + full-text knowledge, PRD diffs, and LangGraph state
            checkpoints inside <code className="rounded bg-muted px-1 py-0.5">packages/db</code>.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Background Worker</CardTitle>
            <CardDescription>pg-boss + LangGraph Agent</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Connected to PostgreSQL with <code className="rounded bg-muted px-1 py-0.5">ping_worker</code>,
            live agent orchestration, and scheduled ownership follow-up sweeps.
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
