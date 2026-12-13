import * as React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { HealthStatusCard } from '@/features/health/components/HealthStatusCard';

export function HomePage(): React.JSX.Element {
  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">
            Autonomous AI Product &amp; Engineering Platform
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Phase 1 data model, cookie-based authentication, role-based permissions, case state
            transitions, and append-only audit trails are active.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/cases">
            <Button>Open Cases</Button>
          </Link>
          <Link to="/login">
            <Button variant="outline">Sign in</Button>
          </Link>
        </div>
      </section>

      <HealthStatusCard />

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">API Gateway</CardTitle>
            <CardDescription>Express + Zod + Helmet + Rate Limiting</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Proxied via <code className="rounded bg-muted px-1 py-0.5">/api/v1</code> with request
            correlation IDs and structured JSON logging.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Database &amp; Vectors</CardTitle>
            <CardDescription>PostgreSQL 16 + Drizzle + pgvector</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            All SQL access is isolated inside <code className="rounded bg-muted px-1 py-0.5">packages/db</code>{' '}
            repositories.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Background Worker</CardTitle>
            <CardDescription>pg-boss Job Queue</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Connected to PostgreSQL with the <code className="rounded bg-muted px-1 py-0.5">ping_worker</code>{' '}
            verification job registered.
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
