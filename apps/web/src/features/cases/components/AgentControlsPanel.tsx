import { addCaseEvidenceSchema } from '@resolveai/shared';
import { Play, PlusCircle } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import type { AgentTriggerAction } from '../api/ownership-api';
import { useAddCaseEvidence, useRunAgentAction } from '../hooks/useOwnership';

const AGENT_ACTIONS: Array<{ trigger: AgentTriggerAction; label: string }> = [
  { trigger: 'message', label: 'Re-run Intake & Classify' },
  { trigger: 'investigate', label: 'Investigate Sandbox' },
  { trigger: 'fix', label: 'Generate Fix & PR' },
  { trigger: 'specify', label: 'Draft / Update PRD' },
  { trigger: 'verify', label: 'Verify Delivery' },
];

export function AgentControlsPanel({ caseId }: { caseId: string }): React.JSX.Element {
  const runAgent = useRunAgentAction(caseId);
  const addEvidence = useAddCaseEvidence(caseId);

  const [showEvidenceForm, setShowEvidenceForm] = React.useState(false);
  const [sourceType, setSourceType] = React.useState('manual_log');
  const [sourceRef, setSourceRef] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const [content, setContent] = React.useState('');
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleRunTrigger = (trigger: AgentTriggerAction) => {
    setStatusMsg(null);
    setErrorMsg(null);
    runAgent.mutate(trigger, {
      onSuccess: () => setStatusMsg(`Queued agent step "${trigger}" via pg-boss worker.`),
      onError: (err) => setErrorMsg(err.message),
    });
  };

  const handleEvidenceSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    const parsed = addCaseEvidenceSchema.safeParse({
      sourceType,
      sourceRef,
      title,
      summary,
      content,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid evidence input');
      return;
    }
    addEvidence.mutate(parsed.data, {
      onSuccess: () => {
        setStatusMsg('Evidence stored and queued for re-classification.');
        setSourceRef('');
        setTitle('');
        setSummary('');
        setContent('');
        setShowEvidenceForm(false);
      },
      onError: (err) => setErrorMsg(err.message),
    });
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Play className="h-4 w-4 text-primary" aria-hidden="true" />
          Engineer &amp; PM Agent Controls
        </CardTitle>
        <CardDescription>
          Trigger specific agent phases or attach technical evidence (logs, SQL output, doc refs).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-2">
          {AGENT_ACTIONS.map((act) => (
            <Button
              key={act.trigger}
              size="sm"
              variant="outline"
              disabled={runAgent.isPending}
              onClick={() => handleRunTrigger(act.trigger)}
            >
              {act.label}
            </Button>
          ))}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowEvidenceForm((prev) => !prev)}
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {showEvidenceForm ? 'Hide Evidence Form' : 'Add Evidence'}
          </Button>
        </div>

        {statusMsg ? <p className="text-xs text-emerald-700">{statusMsg}</p> : null}
        {errorMsg ? (
          <p className="text-xs text-destructive" role="alert">
            {errorMsg}
          </p>
        ) : null}

        {showEvidenceForm ? (
          <form onSubmit={handleEvidenceSubmit} className="space-y-2.5 rounded-md border p-3 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
                placeholder="Source type (e.g. search_logs, sql)"
                className="rounded border border-input bg-background px-2.5 py-1.5"
                required
              />
              <input
                value={sourceRef}
                onChange={(e) => setSourceRef(e.target.value)}
                placeholder="Reference (e.g. collections.service.ts:28)"
                className="rounded border border-input bg-background px-2.5 py-1.5"
                required
              />
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Evidence title"
              className="w-full rounded border border-input bg-background px-2.5 py-1.5"
              required
            />
            <input
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Short summary of what this proves"
              className="w-full rounded border border-input bg-background px-2.5 py-1.5"
              required
            />
            <textarea
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Raw excerpt, query result, or log lines..."
              className="w-full rounded border border-input bg-background px-2.5 py-1.5"
              required
            />
            <Button type="submit" size="sm" disabled={addEvidence.isPending}>
              {addEvidence.isPending ? 'Submitting...' : 'Save Evidence & Re-classify'}
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
