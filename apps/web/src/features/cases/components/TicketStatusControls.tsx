import type { EngineeringTicketRecord, TicketStatus } from '@resolveai/shared';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useUpdateTicketStatus } from '../hooks/useOwnership';

interface TicketStatusControlsProps {
  caseId: string;
  tickets: EngineeringTicketRecord[];
  canEdit: boolean;
}

export function TicketStatusControls({
  caseId,
  tickets,
  canEdit,
}: TicketStatusControlsProps): React.JSX.Element | null {
  const mutation = useUpdateTicketStatus(caseId);
  const [blockerText, setBlockerText] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);

  if (tickets.length === 0) return null;

  const update = (ticketId: string, status: TicketStatus) => {
    setErr(null);
    mutation.mutate(
      {
        ticketId,
        input: {
          status,
          blockerReason: status === 'blocked' ? blockerText.trim() || 'Awaiting dependency' : null,
        },
      },
      { onError: (e) => setErr(e.message) },
    );
  };

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">Ticket Ownership &amp; Blockers</p>
        {canEdit ? (
          <input
            value={blockerText}
            onChange={(e) => setBlockerText(e.target.value)}
            placeholder="Optional blocker note..."
            className="rounded-md border border-input bg-background px-2 py-1 text-xs"
          />
        ) : null}
      </div>
      {tickets.map((t) => (
        <div key={t.id} className="space-y-1.5 rounded-md border p-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{t.title}</span>
            <Badge variant={t.status === 'blocked' ? 'destructive' : 'outline'}>{t.status}</Badge>
          </div>
          {t.blockerReason ? (
            <p className="text-destructive">Blocker: {t.blockerReason}</p>
          ) : null}
          {t.dependsOnTicketIds.length > 0 ? (
            <p className="text-muted-foreground">Dependencies: {t.dependsOnTicketIds.length}</p>
          ) : null}
          {canEdit ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(['in_progress', 'blocked', 'done'] as const).map((nextStatus) => (
                <Button
                  key={nextStatus}
                  size="sm"
                  variant="outline"
                  disabled={mutation.isPending || t.status === nextStatus}
                  onClick={() => update(t.id, nextStatus)}
                >
                  Mark {nextStatus}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ))}
      {err ? <p className="text-xs text-destructive" role="alert">{err}</p> : null}
    </div>
  );
}
