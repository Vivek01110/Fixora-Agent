import type { BugProposalRecord } from '@resolveai/shared';
import { CheckCircle2, Code2, ExternalLink, FileCode2, Wrench } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useApplyProposalEdit } from '../hooks/useOwnership';

interface BugSolutionProposalCardProps {
  caseId: string;
  proposals: BugProposalRecord[];
  canEdit: boolean;
}

const PROPOSAL_STATUS_LABELS: Record<BugProposalRecord['status'], string> = {
  proposed: 'Proposed Fix',
  edited: 'Engineer Edited',
  pr_opened: 'PR Opened',
  verified: 'Verified',
};

export function BugSolutionProposalCard({
  caseId,
  proposals,
  canEdit,
}: BugSolutionProposalCardProps): React.JSX.Element | null {
  const latest = proposals[0];
  const applyMutation = useApplyProposalEdit(caseId);

  const [targetFile, setTargetFile] = React.useState(latest?.faultFilePath ?? '');
  const [codeDraft, setCodeDraft] = React.useState(latest?.proposedCode ?? '');
  const [note, setNote] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const latestId = latest?.id;
  const latestFilePath = latest?.faultFilePath ?? '';
  const latestProposedCode = latest?.proposedCode ?? '';

  React.useEffect(() => {
    if (!latestId) return;
    setTargetFile(latestFilePath);
    setCodeDraft(latestProposedCode);
  }, [latestId, latestFilePath, latestProposedCode]);

  if (!latest) return null;

  const handleApplyEdit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!targetFile.trim() || !codeDraft.trim()) return;
    setFeedback(null);
    applyMutation.mutate(
      {
        targetFile: targetFile.trim(),
        updatedContent: codeDraft,
        note: note.trim() || undefined,
      },
      {
        onSuccess: (updated) => {
          setNote('');
          setFeedback({
            type: updated.testsPassed ? 'success' : 'error',
            text: updated.testsPassed
              ? updated.prUrl
                ? `Patch verified and PR updated (#${updated.prNumber ?? ''}).`
                : 'Patch saved and isolated test suite passed.'
              : 'Patch saved, but isolated tests reported failures. Review output below.',
          });
        },
        onError: (err) => {
          setFeedback({ type: 'error', text: err.message });
        },
      },
    );
  };

  return (
    <Card className="border-primary/25 bg-card/95 shadow-sm">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="h-5 w-5 text-primary" aria-hidden="true" />
            <CardTitle className="text-lg">Code Fault Diagnosis &amp; Proposed Solution</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={latest.testsPassed ? 'success' : 'secondary'}>
              {latest.testsPassed ? 'Tests Passing' : 'Awaiting Verification'}
            </Badge>
            <Badge variant="outline">{PROPOSAL_STATUS_LABELS[latest.status]}</Badge>
          </div>
        </div>
        <CardDescription>
          Investigated against repository source, runtime logs, API responses, and read-only DB state.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 rounded-lg border bg-muted/30 p-4 md:grid-cols-2">
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              Fault File Path
            </p>
            <code
              data-testid="fault-file-path"
              className="block break-all rounded bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
            >
              {latest.faultFilePath ?? 'File path pending identification'}
            </code>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Identified Code Fault
            </p>
            <p className="text-sm leading-relaxed text-foreground">{latest.faultSummary}</p>
          </div>
        </div>

        <div className="space-y-1 rounded-lg border border-emerald-200/70 bg-emerald-50/40 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-800">
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            Proposed Fix Approach
          </p>
          <p className="text-sm leading-relaxed text-slate-900">{latest.proposedSolution}</p>
          {latest.riskAssessment ? (
            <p className="pt-1 text-xs text-muted-foreground">Risk: {latest.riskAssessment}</p>
          ) : null}
          {latest.prUrl ? (
            <a
              href={latest.prUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary underline"
            >
              Open Pull Request {latest.prNumber ? `#${latest.prNumber}` : ''}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        {latest.unifiedDiff ? (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Proposed Diff
            </p>
            <pre className="max-h-60 overflow-auto rounded-md border bg-slate-950 p-3 font-mono text-xs text-slate-100">
              {latest.unifiedDiff}
            </pre>
          </div>
        ) : null}

        {latest.testOutput ? (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Isolated Test Runner Output
            </p>
            <pre className="max-h-40 overflow-auto rounded-md border bg-muted p-3 font-mono text-xs text-foreground">
              {latest.testOutput}
            </pre>
          </div>
        ) : null}

        {canEdit ? (
          <form onSubmit={handleApplyEdit} className="space-y-3 border-t pt-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Edit Proposed Code &amp; Verify in Sandbox</h4>
              <span className="text-xs text-muted-foreground">
                Protected paths (tests/CI/rules) remain blocked
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="space-y-1 text-xs font-medium">
                <span>Target File Path</span>
                <input
                  value={targetFile}
                  onChange={(e) => setTargetFile(e.target.value)}
                  placeholder="src/services/dashboard.service.ts"
                  className="w-full rounded-md border border-input bg-background px-3 py-1.5 font-mono text-xs"
                />
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Revision Note (optional)</span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Describe your adjustment to the proposed solution"
                  className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-medium">
              <span>Proposed File Content</span>
              <textarea
                rows={8}
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value)}
                placeholder="Paste or adjust the target file content to verify your edit..."
                className="w-full rounded-md border border-input bg-background p-3 font-mono text-xs"
              />
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                size="sm"
                disabled={applyMutation.isPending || !targetFile.trim() || !codeDraft.trim()}
              >
                {applyMutation.isPending
                  ? 'Running Isolated Tests...'
                  : 'Apply Edit & Run Isolated Tests'}
              </Button>
              {feedback ? (
                <p
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={`flex items-center gap-1.5 text-xs ${
                    feedback.type === 'error' ? 'text-destructive' : 'text-emerald-700'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  {feedback.text}
                </p>
              ) : null}
            </div>
          </form>
        ) : null}

        {proposals.length > 1 ? (
          <p className="text-xs text-muted-foreground">
            {proposals.length} proposal revisions recorded for this case (showing newest).
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
