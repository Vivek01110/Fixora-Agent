import type { CaseFileSummary } from '@resolveai/shared';
import { FileText } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';

export function CaseFilePanel({ caseFile }: { caseFile: CaseFileSummary }): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
          Case File
        </CardTitle>
        <CardDescription>
          Structured memory used by the agent ({caseFile.recentMessages.length} of{' '}
          {caseFile.totalMessageCount} messages in context).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Facts ({caseFile.facts.length})
          </h3>
          {caseFile.facts.length === 0 ? (
            <p className="text-xs text-muted-foreground">No verified facts extracted yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {caseFile.facts.map((fact) => (
                <li key={fact.id} className="rounded border p-2">
                  <span className="font-medium">{fact.factKey}:</span> {fact.value}{' '}
                  <span className="text-xs text-muted-foreground">({fact.source})</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Open Questions ({caseFile.openQuestions.length})
          </h3>
          {caseFile.openQuestions.length === 0 ? (
            <p className="text-xs text-muted-foreground">No open questions.</p>
          ) : (
            <ul className="space-y-1.5">
              {caseFile.openQuestions.map((q) => (
                <li key={q.id} className="flex items-start justify-between gap-2 rounded border p-2">
                  <span>{q.question}</span>
                  <Badge variant="outline">{q.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Hypotheses &amp; Decisions ({caseFile.hypotheses.length + caseFile.decisions.length})
          </h3>
          {caseFile.decisions.length === 0 && caseFile.hypotheses.length === 0 ? (
            <p className="text-xs text-muted-foreground">No hypotheses or decisions yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {caseFile.hypotheses.map((h) => (
                <li key={h.id} className="rounded border p-2">
                  <Badge variant="secondary" className="mr-1.5">
                    {h.status}
                  </Badge>
                  {h.statement}
                </li>
              ))}
              {caseFile.decisions.map((d) => (
                <li key={d.id} className="rounded border p-2">
                  <span className="font-medium">{d.title}:</span> {d.summary}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
