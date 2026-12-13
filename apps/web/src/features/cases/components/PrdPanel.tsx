import type { PrdVersionRecord } from '@resolveai/shared';
import { BookOpenCheck } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';

export function PrdPanel({ prdVersions }: { prdVersions: PrdVersionRecord[] }): React.JSX.Element {
  const latest = prdVersions.at(-1);

  if (!latest) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpenCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            Product Requirements (PRD)
          </CardTitle>
          <CardDescription>No PRD versions drafted for this case yet.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const prd = latest.structuredData;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpenCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            {prd.title}
          </CardTitle>
          <CardDescription>Diff: {latest.diffSummary || 'Initial draft'}</CardDescription>
        </div>
        <Badge>v{latest.version}</Badge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">Business Problem</p>
          <p className="mt-1">{prd.problem}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Baseline: {prd.currentBaseline} • Users: {prd.users.join(', ')}
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">
            Alternatives (including Non-AI)
          </p>
          <ul className="mt-1 space-y-1.5">
            {prd.alternatives.map((alt) => (
              <li key={alt.title} className="rounded border p-2 text-xs">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <span>{alt.title}</span>
                  <Badge variant={alt.isAi ? 'secondary' : 'outline'}>
                    {alt.isAi ? 'AI' : 'Non-AI'}
                  </Badge>
                </div>
                <p className="mt-1 text-muted-foreground">{alt.description}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Acceptance Criteria
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs">
              {prd.acceptanceCriteria.map((ac) => (
                <li key={ac}>{ac}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">Success Metrics</p>
            <ul className="mt-1 space-y-1 text-xs">
              {prd.successMetrics.map((m) => (
                <li key={m.metric}>
                  <strong>{m.metric}</strong> — baseline: {m.baseline}, target: {m.target}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
