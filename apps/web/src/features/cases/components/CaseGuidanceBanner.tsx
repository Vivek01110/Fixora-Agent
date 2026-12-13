import type { CaseDetailResponse, CaseState, UserRole } from '@resolveai/shared';
import { Compass } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';

const STAGES: Array<{ key: CaseState; label: string }> = [
  { key: 'intake', label: '1. Intake' },
  { key: 'triage', label: '2. Classify' },
  { key: 'investigating', label: '3. Investigate / PRD' },
  { key: 'awaiting_approval', label: '4. Approval' },
  { key: 'in_delivery', label: '5. Delivery' },
  { key: 'verifying', label: '6. Verify' },
  { key: 'closed', label: '7. Closed' },
];

function getStageIndex(state: CaseState): number {
  if (state === 'specifying') return 2;
  const idx = STAGES.findIndex((s) => s.key === state);
  return idx === -1 ? 0 : idx;
}

function getGuidanceMessage(detail: CaseDetailResponse, role?: UserRole): string {
  const { state } = detail.case;
  const openQs = detail.caseFile.openQuestions.filter((q) => q.status === 'open');
  const openConflicts = detail.conflicts.filter((c) => c.status === 'open');
  const pendingApproval = detail.approvals.find((a) => a.status === 'pending');

  if (state === 'intake' || (state === 'triage' && openQs.length > 0)) {
    return openQs.length > 0
      ? `The AI agent needs ${openQs.length} detail(s) answered below in Conversation to classify and act accurately.`
      : 'Intake in progress: the AI agent is analyzing your report and will ask questions or classify shortly.';
  }
  if (state === 'investigating') {
    return 'Engineer & AI investigation active: inspect Stored Evidence and Tool-Call Gateway Logs, or add extra evidence below.';
  }
  if (state === 'specifying') {
    return openConflicts.length > 0
      ? `${openConflicts.length} stakeholder conflict(s) detected. Resolve conflicts side by side before PRD approval can proceed.`
      : 'Product Manager AI has drafted a structured PRD with alternatives and success metrics.';
  }
  if (state === 'awaiting_approval') {
    return pendingApproval
      ? role === 'approver' || role === 'admin'
        ? 'Action required: review the PRD or change request below and click Approve, Request Changes, or Reject.'
        : 'Waiting on an Approver to sign off on the PRD or config change before tickets or delivery proceed.'
      : 'Case is awaiting stakeholder approval.';
  }
  if (state === 'in_delivery') {
    return 'Delivery is underway: engineers can update ticket statuses/blockers or run Delivery Verification when complete.';
  }
  if (state === 'verifying') {
    return 'Ready for final verification: confirm below in Ownership & Verification whether your issue is resolved or reopen with notes.';
  }
  if (state === 'reopened') {
    return 'Case reopened with full prior history after failed verification. Reply or re-run investigation with the failure details.';
  }
  if (state === 'escalated') {
    return 'Case escalated for human attention after retry/follow-up SLA limits. Review timeline and investigation report.';
  }
  return 'Case verified and closed. Resolved details are indexed into ResolveAI knowledge for future issues.';
}

export function CaseGuidanceBanner({
  detail,
  userRole,
}: {
  detail: CaseDetailResponse;
  userRole?: UserRole;
}): React.JSX.Element {
  const currentIdx = getStageIndex(detail.case.state);
  const openQs = detail.caseFile.openQuestions.filter((q) => q.status === 'open');
  const guidance = getGuidanceMessage(detail, userRole);

  return (
    <Card className="border-primary/30 bg-muted/20">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Compass className="h-4 w-4 text-primary" aria-hidden="true" />
            Workflow Progress &amp; Next Step
          </CardTitle>
          <Badge variant={detail.case.state === 'escalated' ? 'destructive' : 'secondary'}>
            Stage: {detail.case.state}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {STAGES.map((stage, idx) => (
            <Badge
              key={stage.key}
              variant={
                idx < currentIdx ? 'success' : idx === currentIdx ? 'default' : 'outline'
              }
            >
              {stage.label}
            </Badge>
          ))}
        </div>

        <p className="font-medium text-foreground">{guidance}</p>

        {openQs.length > 0 ? (
          <div className="rounded-md border bg-card p-3 text-xs">
            <p className="font-semibold text-foreground">
              Agent Follow-Up Questions ({openQs.length}) — reply in Conversation below:
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
              {openQs.map((q) => (
                <li key={q.id}>{q.question}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
