import {
  CASE_CLASSIFICATIONS,
  overrideClassificationSchema,
  type CaseClassification,
  type ClassificationRecord,
} from '@resolveai/shared';
import { ShieldAlert, Tag } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useOverrideClassification } from '../hooks/useCases';

export function ClassificationCard({
  caseId,
  classifications,
  canOverride,
}: {
  caseId: string;
  classifications: ClassificationRecord[];
  canOverride: boolean;
}): React.JSX.Element {
  const current = classifications.find((c) => c.isCurrent) ?? classifications[0];
  const overrideMutation = useOverrideClassification(caseId);
  const [showOverride, setShowOverride] = React.useState(false);
  const [category, setCategory] = React.useState<CaseClassification>(current?.category ?? 'bug');
  const [reason, setReason] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const handleOverride = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setFormError(null);
    const parsed = overrideClassificationSchema.safeParse({ category, reason });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid override');
      return;
    }
    overrideMutation.mutate(parsed.data, {
      onSuccess: () => {
        setReason('');
        setShowOverride(false);
      },
      onError: (err) => setFormError(err.message),
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Tag className="h-4 w-4 text-primary" aria-hidden="true" />
            Classification
          </CardTitle>
          <CardDescription>Evidence-backed category and revision history</CardDescription>
        </div>
        {current ? <Badge>{current.category}</Badge> : <Badge variant="secondary">Pending</Badge>}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {current ? (
          <div className="space-y-2">
            <p>{current.rationale}</p>
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span>Confidence: {Math.round(current.confidence * 100)}%</span>
              <span>Evidence IDs: {current.evidenceIds.length}</span>
              <span>By: {current.createdBy}</span>
            </div>
            {current.whatWouldChangeDecision ? (
              <p className="rounded bg-muted/50 p-2 text-xs text-muted-foreground">
                <strong>Would change decision:</strong> {current.whatWouldChangeDecision}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Classification will appear once intake gathers sufficient context.
          </p>
        )}

        {canOverride ? (
          <div className="space-y-3 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setShowOverride((prev) => !prev)}>
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              {showOverride ? 'Cancel Override' : 'Override Classification'}
            </Button>

            {showOverride ? (
              <form onSubmit={handleOverride} className="space-y-3 rounded border p-3">
                <div className="space-y-1">
                  <label htmlFor="override-category" className="text-xs font-medium">
                    New Classification
                  </label>
                  <select
                    id="override-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CaseClassification)}
                    className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
                  >
                    {CASE_CLASSIFICATIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="override-reason" className="text-xs font-medium">
                    Reason (stored as feedback)
                  </label>
                  <input
                    id="override-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explain why this classification is being overridden..."
                    className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
                    required
                  />
                </div>
                {formError ? (
                  <p className="text-xs text-destructive" role="alert">
                    {formError}
                  </p>
                ) : null}
                <Button type="submit" size="sm" disabled={overrideMutation.isPending}>
                  {overrideMutation.isPending ? 'Saving...' : 'Confirm Override'}
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}

        {classifications.length > 1 ? (
          <div className="border-t pt-3">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              History ({classifications.length})
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {classifications.map((c) => (
                <li key={c.id}>
                  <span className="font-medium text-foreground">{c.category}</span> ({c.createdBy}) —{' '}
                  {c.rationale}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
