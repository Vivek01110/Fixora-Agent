import type {
  ApprovalAction,
  ApprovalRecord,
  EngineeringTicketRecord,
  StakeholderConflictRecord,
} from '@resolveai/shared';
import { AlertTriangle, CheckCircle2, Ticket } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useDecideApproval, useResolveConflict } from '../hooks/useCases';

export function ConflictsAndApprovalsPanel({
  caseId,
  conflicts,
  approvals,
  tickets,
  canResolveConflict,
  canApprove,
}: {
  caseId: string;
  conflicts: StakeholderConflictRecord[];
  approvals: ApprovalRecord[];
  tickets: EngineeringTicketRecord[];
  canResolveConflict: boolean;
  canApprove: boolean;
}): React.JSX.Element {
  const resolveMutation = useResolveConflict(caseId);
  const approvalMutation = useDecideApproval(caseId);
  const [resolutionText, setResolutionText] = React.useState('');
  const [approvalComment, setApprovalComment] = React.useState('');
  const [actionError, setActionError] = React.useState<string | null>(null);

  const hasOpenConflicts = conflicts.some((c) => c.status === 'open');
  const pendingApproval = approvals.find((a) => a.status === 'pending');

  const handleResolve = (conflictId: string): void => {
    setActionError(null);
    resolveMutation.mutate(
      { conflictId, input: { resolutionOutcome: resolutionText } },
      {
        onSuccess: () => setResolutionText(''),
        onError: (err) => setActionError(err.message),
      },
    );
  };

  const handleDecide = (approvalId: string, action: ApprovalAction): void => {
    setActionError(null);
    approvalMutation.mutate(
      { approvalId, input: { action, comment: approvalComment || `Decision: ${action}` } },
      {
        onSuccess: () => setApprovalComment(''),
        onError: (err) => setActionError(err.message),
      },
    );
  };

  return (
    <div className="space-y-6">
      {conflicts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Stakeholder Conflicts ({conflicts.filter((c) => c.status === 'open').length} open)
            </CardTitle>
            <CardDescription>
              Contradicting positions are preserved side by side; approvals and tickets are blocked
              until resolved.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {conflicts.map((conflict) => (
              <div key={conflict.id} className="space-y-3 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{conflict.topic}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">Owner: {conflict.decisionOwnerRole}</Badge>
                    <Badge variant={conflict.status === 'open' ? 'destructive' : 'success'}>
                      {conflict.status}
                    </Badge>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded bg-muted/40 p-2.5 text-xs">
                    <p className="font-semibold">
                      {conflict.stakeholderAName} ({conflict.stakeholderARole})
                    </p>
                    <p className="mt-1">{conflict.statementA}</p>
                    <p className="mt-1 text-muted-foreground">{conflict.recordedAAt}</p>
                  </div>
                  <div className="rounded bg-muted/40 p-2.5 text-xs">
                    <p className="font-semibold">
                      {conflict.stakeholderBName} ({conflict.stakeholderBRole})
                    </p>
                    <p className="mt-1">{conflict.statementB}</p>
                    <p className="mt-1 text-muted-foreground">{conflict.recordedBAt}</p>
                  </div>
                </div>
                {conflict.resolutionOutcome ? (
                  <p className="text-xs text-emerald-700">
                    <strong>Resolution:</strong> {conflict.resolutionOutcome}
                  </p>
                ) : canResolveConflict ? (
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={resolutionText}
                      onChange={(e) => setResolutionText(e.target.value)}
                      placeholder="Record authoritative conflict resolution..."
                      className="min-w-64 flex-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
                    />
                    <Button
                      size="sm"
                      disabled={resolveMutation.isPending || resolutionText.trim().length < 5}
                      onClick={() => handleResolve(conflict.id)}
                    >
                      Resolve Conflict
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {pendingApproval ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
              Pending Approval ({pendingApproval.approvalType})
            </CardTitle>
            <CardDescription>
              Human approval is required before generating engineering tickets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {hasOpenConflicts ? (
              <p className="text-xs text-destructive" role="alert">
                Approval is blocked until all open stakeholder conflicts are resolved.
              </p>
            ) : canApprove ? (
              <>
                <input
                  value={approvalComment}
                  onChange={(e) => setApprovalComment(e.target.value)}
                  placeholder="Approval decision rationale..."
                  className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={approvalMutation.isPending}
                    onClick={() => handleDecide(pendingApproval.id, 'approve')}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={approvalMutation.isPending}
                    onClick={() => handleDecide(pendingApproval.id, 'request_changes')}
                  >
                    Request Changes
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={approvalMutation.isPending}
                    onClick={() => handleDecide(pendingApproval.id, 'reject')}
                  >
                    Reject
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Awaiting an approver or admin.</p>
            )}
            {actionError ? (
              <p className="text-xs text-destructive" role="alert">
                {actionError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {tickets.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Ticket className="h-4 w-4 text-primary" aria-hidden="true" />
              Engineering Tickets ({tickets.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {tickets.map((ticket) => (
              <div key={ticket.id} className="rounded-md border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{ticket.title}</span>
                  <Badge variant="outline">{ticket.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{ticket.description}</p>
                {ticket.acceptanceCriteria.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs">
                    {ticket.acceptanceCriteria.map((ac) => (
                      <li key={ac}>{ac}</li>
                    ))}
                  </ul>
                ) : null}
                {ticket.dependsOnTicketIds.length > 0 ? (
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    Depends on: {ticket.dependsOnTicketIds.join(', ')}
                  </p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
