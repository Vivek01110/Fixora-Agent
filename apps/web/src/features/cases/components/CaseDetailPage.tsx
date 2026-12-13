import { hasPermission, type CaseState } from '@resolveai/shared';
import { ArrowLeft, Radio } from 'lucide-react';
import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCurrentUser } from '@/features/auth/hooks/useAuth';
import { useCaseDetail, useTransitionCase } from '../hooks/useCases';
import { useCaseStream } from '../hooks/useCaseStream';
import { AgentControlsPanel } from './AgentControlsPanel';
import { BugSolutionProposalCard } from './BugSolutionProposalCard';
import { CaseChatPanel } from './CaseChatPanel';
import { CaseFilePanel } from './CaseFilePanel';
import { CaseGuidanceBanner } from './CaseGuidanceBanner';
import { CaseTimelineCard } from './CaseTimelineCard';
import { ClassificationCard } from './ClassificationCard';
import { ConflictsAndApprovalsPanel } from './ConflictsAndApprovalsPanel';
import { EvidenceAndToolsPanel } from './EvidenceAndToolsPanel';
import { OwnershipPanel } from './OwnershipPanel';
import { PrdPanel } from './PrdPanel';
import { RequesterCaseView } from './RequesterCaseView';

type CaseWorkspaceTab = 'all' | 'chat' | 'evidence' | 'prd' | 'ownership';

export function CaseDetailPage(): React.JSX.Element {
  const { id = '' } = useParams<{ id: string }>();
  const { data: currentUser } = useCurrentUser();
  const sseConnected = useCaseStream(id);
  const { data, isLoading, isError, error } = useCaseDetail(id, !sseConnected);
  const transitionMutation = useTransitionCase(id);

  const [activeTab, setActiveTab] = React.useState<CaseWorkspaceTab>('all');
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

  if (currentUser?.role === 'requester') {
    return <RequesterCaseView detail={data} sseConnected={sseConnected} />;
  }

  const canOverride = currentUser ? hasPermission(currentUser.role, 'cases:transition') : false;
  const canApprove = currentUser ? hasPermission(currentUser.role, 'approvals:decide') : false;
  const showSection = (tab: Exclude<CaseWorkspaceTab, 'all'>) =>
    activeTab === 'all' || activeTab === tab;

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

  const tabs: Array<{ key: CaseWorkspaceTab; label: string }> = [
    { key: 'all', label: 'All Sections' },
    { key: 'chat', label: `Chat & Case File (${data.messages.length})` },
    {
      key: 'evidence',
      label: `Evidence & Tools (${data.caseFile.evidence.length + data.toolCalls.length})`,
    },
    { key: 'prd', label: `PRD & Tickets (${data.prdVersions.length + data.tickets.length})` },
    { key: 'ownership', label: `Ownership & Audit (${data.followUps.length + data.timeline.length})` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          to="/cases"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Cases
        </Link>
        <Badge variant={sseConnected ? 'success' : 'secondary'}>
          <Radio className="mr-1 h-3 w-3" aria-hidden="true" />
          {sseConnected ? 'Live SSE' : 'Auto-Sync'}
        </Badge>
      </div>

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
              <h3 className="text-sm font-medium">Allowed State Transitions</h3>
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

      <CaseGuidanceBanner detail={data} userRole={currentUser?.role} />

      <div className="flex flex-wrap gap-1.5 rounded-lg border bg-card p-2">
        {tabs.map((tab) => (
          <Button
            key={tab.key}
            size="sm"
            variant={activeTab === tab.key ? 'default' : 'ghost'}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {showSection('chat') ? (
        <div className="space-y-6">
          <BugSolutionProposalCard
            caseId={id}
            proposals={data.proposals ?? []}
            canEdit={canOverride}
          />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CaseChatPanel caseId={id} messages={data.messages} />
            <div className="space-y-6">
              <ClassificationCard
                caseId={id}
                classifications={data.classifications}
                canOverride={canOverride}
              />
              <CaseFilePanel caseFile={data.caseFile} />
            </div>
          </div>
        </div>
      ) : null}

      {showSection('evidence') ? (
        <div className="space-y-6">
          {canOverride ? <AgentControlsPanel caseId={id} /> : null}
          <EvidenceAndToolsPanel evidence={data.caseFile.evidence} toolCalls={data.toolCalls} />
        </div>
      ) : null}

      {showSection('prd') ? (
        <div className="space-y-6">
          <PrdPanel prdVersions={data.prdVersions} />
          <ConflictsAndApprovalsPanel
            caseId={id}
            conflicts={data.conflicts}
            approvals={data.approvals}
            tickets={data.tickets}
            canResolveConflict={canOverride}
            canApprove={canApprove}
          />
        </div>
      ) : null}

      {showSection('ownership') ? (
        <div className="space-y-6">
          <OwnershipPanel
            caseId={id}
            caseState={data.case.state}
            caseTitle={data.case.title}
            duplicateLink={data.duplicateLink ?? null}
            followUps={data.followUps ?? []}
            notifications={data.notifications ?? []}
            tickets={data.tickets}
            canEdit={canOverride}
            canConfirmVerification={canOverride || currentUser?.id === data.case.requesterId}
          />
          <CaseTimelineCard timeline={data.timeline} />
        </div>
      ) : null}
    </div>
  );
}
