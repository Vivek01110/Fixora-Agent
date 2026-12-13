import type { CaseFileSummary, ToolCallRecord } from '@resolveai/shared';
import { FileSearch, Terminal } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';

function policyBadgeVariant(decision: ToolCallRecord['policyDecision']) {
  if (decision === 'allow') return 'success' as const;
  if (decision === 'deny') return 'destructive' as const;
  return 'secondary' as const;
}

export function EvidenceAndToolsPanel({
  evidence,
  toolCalls,
}: {
  evidence: CaseFileSummary['evidence'];
  toolCalls: ToolCallRecord[];
}): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSearch className="h-4 w-4 text-primary" aria-hidden="true" />
            Stored Evidence ({evidence.length})
          </CardTitle>
          <CardDescription>
            Verified artifacts collected from sandbox logs, docs, config, code, and read-only SQL.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {evidence.length === 0 ? (
            <p className="text-sm text-muted-foreground">No evidence collected yet.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {evidence.map((ev) => (
                <li key={ev.id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{ev.sourceType}</Badge>
                    <span className="font-medium">{ev.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{ev.summary}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    Ref: {ev.sourceRef} • ID: {ev.id}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Terminal className="h-4 w-4 text-primary" aria-hidden="true" />
            Tool-Call Gateway Log ({toolCalls.length})
          </CardTitle>
          <CardDescription>
            Every tool invocation with gateway policy decision, status, and PII-redacted trace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {toolCalls.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tool calls recorded yet.</p>
          ) : (
            <ol className="space-y-2.5 text-sm">
              {toolCalls.map((call) => (
                <li key={call.id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">{call.toolName}</span>
                      <Badge variant={policyBadgeVariant(call.policyDecision)}>
                        {call.policyDecision}
                      </Badge>
                      <Badge variant="outline">{call.status}</Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {call.durationMs !== null ? `${call.durationMs} ms` : ''}
                    </span>
                  </div>
                  {call.error ? (
                    <p className="mt-1 text-xs text-destructive">{call.error}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
