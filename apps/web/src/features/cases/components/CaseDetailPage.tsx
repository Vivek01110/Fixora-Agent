import type { CaseState } from '@resolveai/shared';
import { ArrowLeft, Clock, GitCommitHorizontal } from 'lucide-react';
import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCaseDetail, useTransitionCase } from '../hooks/useCases';

export function CaseDetailPage(): React.JSX.Element {
  const { id = '' } = useParams<{ id: string }>();
  const { data, isLoading, isError, error } = useCaseDetail(id);
  const transitionMutation = useTransitionCase(id);
  const [reason, setReason] = React.useState('');
  const [transitionError, setTransitionError] = React.useState<string | null>(null);

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading case details...</p>;
  }

  if (isError || !data) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive" role="alert">
          Unable to load case: {error?.message ?? 'Not found'}
        </p>
        <Link to="/cases">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Cases
          </Button>
        </Link>
      </div>
    );
  }

  const handleTransition = (toState: CaseState): void => {
    setTransitionError(null);
    transitionMutation.mutate(
      { toState, reason: reason.trim() || undefined },
      {
        onSuccess: () => setReason(''),
        onError: (err) => setTransitionError(err.message),
      },
    );
  };

  return (
    <div className="space-y-6">
      <Link
        to="/cases"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Cases
      </Link>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">{data.case.caseNumber}</span>
            <Badge>{data.case.state}</Badge>
            <Badge variant="secondary">{data.case.priority}</Badge>
          </div>
          <CardTitle className="pt-1 text-xl">{data.case.title}</CardTitle>
          <CardDescription>
            Requested by {data.case.requesterName} • Opened{' '}
            {new Date(data.case.createdAt).toLocaleString()}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="whitespace-pre-wrap text-sm">{data.case.description}</p>

          {data.allowedTransitions.length > 0 ? (
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium">Allowed State Transitions</h3>
              </div>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional transition rationale (recorded in audit trail)"
                className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
              />
              <div className="flex flex-wrap gap-2">
                {data.allowedTransitions.map((nextState) => (
                  <Button
                    key={nextState}
                    variant="outline"
                    size="sm"
                    disabled={transitionMutation.isPending}
                    onClick={() => handleTransition(nextState)}
                  >
                    Move to {nextState}
                  </Button>
                ))}
              </div>
              {transitionError ? (
                <p className="text-sm text-destructive" role="alert">
                  {transitionError}
                </p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
            Case Timeline &amp; Audit Trail
          </CardTitle>
          <CardDescription>
            Chronological log of messages, state transitions, decisions, facts, and evidence.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.timeline.length === 0 ? (
            <p className="text-sm text-muted-foreground">No timeline events recorded yet.</p>
          ) : (
            <ol className="space-y-4">
              {data.timeline.map((item) => (
                <li key={item.id} className="flex gap-3 border-l-2 border-border pl-4">
                  <GitCommitHorizontal
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="outline">{item.kind}</Badge>
                      <span className="font-medium text-foreground">{item.title}</span>
                      <span className="text-muted-foreground">by {item.actorRole}</span>
                      <span className="text-muted-foreground">
                        • {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">{item.summary}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
