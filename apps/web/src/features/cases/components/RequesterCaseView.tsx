import type { CaseDetailResponse, CaseState } from '@resolveai/shared';
import { ArrowLeft, CheckCircle2, MessageSquare, Radio } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { usePostCaseMessage } from '../hooks/useCases';
import { useConfirmVerification } from '../hooks/useOwnership';
import { RequesterFollowUpCard } from './RequesterFollowUpCard';

interface RequesterCaseViewProps {
  detail: CaseDetailResponse;
  sseConnected: boolean;
}

const REQUESTER_STEPS = [
  { id: 1, title: 'Submitted' }, { id: 2, title: 'Clarifying Details' },
  { id: 3, title: 'Engineer Reviewing' }, { id: 4, title: 'Ready to Confirm' },
] as const;

const IN_PROGRESS_STATES = new Set<CaseState>([
  'investigating', 'specifying', 'awaiting_approval', 'in_delivery', 'escalated',
]);

function getRequesterStepIndex(state: CaseState, hasOpenQuestions: boolean): number {
  if (state === 'verifying' || state === 'closed') return 4;
  if (IN_PROGRESS_STATES.has(state)) return 3;
  return state === 'triage' || hasOpenQuestions ? 2 : 1;
}

function formatSenderLabel(senderRole: string): string {
  if (senderRole === 'agent') return 'ResolveAI Assistant';
  return senderRole === 'requester' ? 'You' : 'Support Team';
}

function getMessageStyle(senderRole: string): string {
  if (senderRole === 'agent') return 'border-blue-200 bg-blue-50/40';
  return senderRole === 'requester' ? 'bg-background' : 'border-emerald-200 bg-emerald-50/40';
}

function getFriendlyStatusCopy(state: CaseState, hasOpenQuestions: boolean): string {
  if (state === 'verifying') return 'A solution is ready. Please confirm if your issue is resolved.';
  if (state === 'closed') return 'This request has been resolved and closed.';
  if (hasOpenQuestions) {
    return 'Please answer the follow-up questions below so our engineering team has full context.';
  }
  if (state === 'intake' || state === 'triage') {
    return 'ResolveAI is reviewing your report and preparing any needed follow-up questions.';
  }
  return 'Thank you for the details. An engineer has your clarified context and is resolving this.';
}

export function RequesterCaseView({
  detail,
  sseConnected,
}: RequesterCaseViewProps): React.JSX.Element {
  const [replyDraft, setReplyDraft] = React.useState('');
  const [verifyComment, setVerifyComment] = React.useState('');
  const [actionError, setActionError] = React.useState<string | null>(null);

  const postMessageMutation = usePostCaseMessage(detail.case.id);
  const verifyMutation = useConfirmVerification(detail.case.id);

  const openQuestions = detail.caseFile.openQuestions.filter((q) => q.status === 'open');
  const latestAgentMessage = [...detail.messages]
    .reverse()
    .find((m) => m.senderRole === 'agent' && (m.suggestedReplies?.length ?? 0) > 0);
  const suggestedReplies = latestAgentMessage?.suggestedReplies ?? [];
  const latestMessage = detail.messages[detail.messages.length - 1];
  const isWaitingForAgent =
    detail.case.state !== 'closed' &&
    detail.case.state !== 'verifying' &&
    (detail.messages.length <= 1 || latestMessage?.senderRole === 'requester');
  const stepIndex = getRequesterStepIndex(detail.case.state, openQuestions.length > 0);
  const friendlyCopy = getFriendlyStatusCopy(detail.case.state, openQuestions.length > 0);

  const handleSendReply = (e: React.FormEvent): void => {
    e.preventDefault();
    const trimmed = replyDraft.trim();
    if (trimmed.length < 2) return;
    setActionError(null);
    postMessageMutation.mutate(
      { content: trimmed },
      {
        onSuccess: () => setReplyDraft(''),
        onError: (err) => setActionError(err.message),
      },
    );
  };

  const handleConfirm = (confirmed: boolean): void => {
    setActionError(null);
    const comment =
      verifyComment.trim() ||
      (confirmed ? 'Confirmed resolved by requester' : 'Issue still persists per requester');
    verifyMutation.mutate(
      { confirmed, comment },
      {
        onSuccess: () => setVerifyComment(''),
        onError: (err) => setActionError(err.message),
      },
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/cases" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Requests
        </Link>
        <Badge variant={sseConnected ? 'success' : 'secondary'}>
          <Radio className="mr-1 h-3 w-3" aria-hidden="true" />
          {sseConnected ? 'Live Updates On' : 'Auto-Sync'}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">{detail.case.caseNumber}</span>
            <Badge variant={detail.case.state === 'closed' ? 'success' : 'default'}>
              {detail.case.state === 'closed' ? 'Resolved' : REQUESTER_STEPS[stepIndex - 1]?.title}
            </Badge>
          </div>
          <CardTitle className="pt-1 text-xl">{detail.case.title}</CardTitle>
          <CardDescription>Opened {new Date(detail.case.createdAt).toLocaleString()}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{detail.case.description}</p>
          <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
            {REQUESTER_STEPS.map((step) => (
              <div
                key={step.id}
                className={`rounded-md border px-3 py-2 text-xs font-medium ${
                  step.id <= stepIndex
                    ? 'border-primary/40 bg-primary/5 text-foreground'
                    : 'border-muted bg-muted/30 text-muted-foreground'
                }`}
              >
                <span className="mr-1 font-mono text-[11px]">{step.id}.</span>
                {step.title}
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{friendlyCopy}</p>
        </CardContent>
      </Card>

      <RequesterFollowUpCard openQuestions={openQuestions} suggestedReplies={suggestedReplies} onSelectSuggestion={setReplyDraft} />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" aria-hidden="true" />
            <CardTitle className="text-lg">Conversation</CardTitle>
          </div>
          <CardDescription>Messages between you and ResolveAI support.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
            {detail.messages.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Waiting for ResolveAI&apos;s initial follow-up check...
              </p>
            ) : (
              detail.messages.map((m) => (
                <div key={m.id} className={`rounded-lg border p-3.5 text-sm ${getMessageStyle(m.senderRole)}`}>
                  <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{formatSenderLabel(m.senderRole)}</span>
                    <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                </div>
              ))
            )}
            {isWaitingForAgent ? (
              <p role="status" className="rounded-md border border-blue-200 bg-blue-50/50 px-3 py-2 text-xs text-blue-800">
                ResolveAI is analyzing your update and preparing the next response...
              </p>
            ) : null}
          </div>
          <form onSubmit={handleSendReply} className="space-y-2 border-t pt-3">
            <label htmlFor="requester-reply-input" className="text-xs font-medium text-muted-foreground">
              Your Reply
            </label>
            <textarea
              id="requester-reply-input"
              rows={3}
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              placeholder="Answer the question above or share any extra details..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            {actionError ? <p role="alert" className="text-xs text-destructive">{actionError}</p> : null}
            <Button type="submit" size="sm" disabled={postMessageMutation.isPending || replyDraft.trim().length < 2}>
              {postMessageMutation.isPending ? 'Sending...' : 'Send Reply'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {detail.case.state === 'verifying' ? (
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <CardTitle className="text-lg">Please Confirm Resolution</CardTitle>
            </div>
            <CardDescription>Our team marked this issue ready for verification.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <input
              value={verifyComment}
              onChange={(e) => setVerifyComment(e.target.value)}
              placeholder="Optional feedback on the fix"
              className="w-full rounded-md border border-input bg-white px-3 py-1.5 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={verifyMutation.isPending} onClick={() => handleConfirm(true)}>
                Confirm Issue Resolved
              </Button>
              <Button size="sm" variant="outline" disabled={verifyMutation.isPending} onClick={() => handleConfirm(false)}>
                Still Happening — Reopen
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {detail.notifications.length > 0 ? (
        <Card>
          <CardHeader><CardTitle className="text-base">Recent Updates</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {detail.notifications.map((n) => (
              <div key={n.id} className="rounded border px-3 py-2 text-xs">
                <p className="font-medium text-foreground">{n.title}</p>
                <p className="text-muted-foreground">{n.body}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
