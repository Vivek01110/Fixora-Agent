import type {
  CaseState,
  DuplicateLinkRecord,
  EngineeringTicketRecord,
  FollowUpRecord,
  InAppNotificationRecord,
} from '@resolveai/shared';
import { Bell, BookOpen, CheckCircle2, Clock, Link2Off } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import {
  useAdvanceDemoTime,
  useConfirmVerification,
  useDemoClock,
  useKnowledgeSearch,
  useUnlinkDuplicate,
} from '../hooks/useOwnership';
import { TicketStatusControls } from './TicketStatusControls';

interface OwnershipPanelProps {
  caseId: string;
  caseState: CaseState;
  caseTitle: string;
  duplicateLink: DuplicateLinkRecord | null;
  followUps: FollowUpRecord[];
  notifications: InAppNotificationRecord[];
  tickets: EngineeringTicketRecord[];
  canEdit: boolean;
  canConfirmVerification: boolean;
}

export function OwnershipPanel({
  caseId,
  caseState,
  caseTitle,
  duplicateLink,
  followUps,
  notifications,
  tickets,
  canEdit,
  canConfirmVerification,
}: OwnershipPanelProps): React.JSX.Element {
  const unlinkMutation = useUnlinkDuplicate(caseId);
  const verifyMutation = useConfirmVerification(caseId);
  const advanceMutation = useAdvanceDemoTime(caseId);
  const clockQuery = useDemoClock();
  const knowledgeQuery = useKnowledgeSearch(caseTitle);

  const [unlinkReason, setUnlinkReason] = React.useState('');
  const [verifyComment, setVerifyComment] = React.useState('');
  const [sweepMsg, setSweepMsg] = React.useState<string | null>(null);

  const handleAdvance = (hours: number) => {
    advanceMutation.mutate(hours, {
      onSuccess: (res) =>
        setSweepMsg(
          `Clock ${new Date(res.clock.simulatedNow).toLocaleString()} • Follow-ups +${res.sweep.followUpsCreated}, Notifications +${res.sweep.notificationsCreated}, Escalations +${res.sweep.escalationsTriggered}`,
        ),
    });
  };

  return (
    <div className="space-y-4">
      {duplicateLink ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Link2Off className="h-4 w-4 text-primary" aria-hidden="true" />
              Duplicate Link ({duplicateLink.canonicalCaseNumber})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="font-medium">{duplicateLink.canonicalTitle}</p>
            <ul className="list-disc pl-5 text-xs text-muted-foreground">
              {duplicateLink.matchingEvidence.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <input
                  value={unlinkReason}
                  onChange={(e) => setUnlinkReason(e.target.value)}
                  placeholder="Why is this not a duplicate?"
                  className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={unlinkMutation.isPending || unlinkReason.trim().length < 5}
                  onClick={() => unlinkMutation.mutate({ reason: unlinkReason.trim() })}
                >
                  Unlink Duplicate
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {caseState === 'verifying' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
              Delivery Verification &amp; Requester Sign-Off
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {canConfirmVerification ? (
              <>
                <input
                  value={verifyComment}
                  onChange={(e) => setVerifyComment(e.target.value)}
                  placeholder="Verification outcome or failure notes..."
                  className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={verifyMutation.isPending || verifyComment.trim().length < 3}
                    onClick={() => verifyMutation.mutate({ confirmed: true, comment: verifyComment.trim() })}
                  >
                    Confirm Resolution (Close)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive text-destructive"
                    disabled={verifyMutation.isPending || verifyComment.trim().length < 3}
                    onClick={() => verifyMutation.mutate({ confirmed: false, comment: verifyComment.trim() })}
                  >
                    Verification Failed (Reopen)
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Awaiting requester verification confirmation.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
              Ownership Follow-Ups, Notifications &amp; Demo Clock
            </span>
            {canEdit ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Offset: +{clockQuery.data?.offsetHours ?? 0}h
                </span>
                <Button size="sm" variant="outline" disabled={advanceMutation.isPending} onClick={() => handleAdvance(24)}>
                  Advance +24h
                </Button>
                <Button size="sm" variant="secondary" disabled={advanceMutation.isPending} onClick={() => handleAdvance(48)}>
                  Advance +48h
                </Button>
              </div>
            ) : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {sweepMsg ? <p className="text-xs text-primary">{sweepMsg}</p> : null}
          {followUps.length > 0 ? (
            <div className="space-y-1.5">
              {followUps.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs">
                  <span>[{f.followUpType} → {f.targetRole}] {f.prompt}</span>
                  <Badge variant={f.status === 'escalated' ? 'destructive' : 'secondary'}>{f.status}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No scheduled follow-ups yet.</p>
          )}
          {notifications.length > 0 ? (
            <div className="space-y-1 border-t pt-2 text-xs">
              <p className="font-medium">In-App Notifications</p>
              {notifications.map((n) => (
                <p key={n.id} className="text-muted-foreground">• {n.title}: {n.body}</p>
              ))}
            </div>
          ) : null}
          <TicketStatusControls caseId={caseId} tickets={tickets} canEdit={canEdit} />
          {knowledgeQuery.data && knowledgeQuery.data.unresolvedConflicts.length > 0 ? (
            <div className="rounded-md border border-destructive/40 p-2 text-xs text-destructive">
              <p className="flex items-center gap-1 font-medium">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Unresolved Knowledge Conflicts ({knowledgeQuery.data.unresolvedConflicts.length})
              </p>
              {knowledgeQuery.data.unresolvedConflicts.map((c) => (
                <p key={c.id}>{c.title} ({c.source}, {c.status})</p>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
