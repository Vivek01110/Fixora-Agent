import { CASE_PRIORITIES, createCaseRequestSchema, type CasePriority } from '@resolveai/shared';
import { Sparkles } from 'lucide-react';
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCreateCase } from '../hooks/useCases';

const CASE_TEMPLATES = [
  {
    label: 'Bug: Dashboard Mismatch',
    title: 'Collection dashboard numbers mismatch daily export',
    description:
      'On 2026-12-10, the collection dashboard shows higher total collected INR than the settled finance export.',
    priority: 'high' as CasePriority,
  },
  {
    label: 'Feature: Agent Productivity',
    title: 'Improve recovery agent wrap-up productivity',
    description: 'We need AI to reduce manual post-call CRM wrap-up time and improve agent productivity.',
    priority: 'medium' as CasePriority,
  },
  {
    label: 'Policy: 7 PM Dialer Block',
    title: 'Agents blocked from calling customers after 7 PM',
    description: 'The system is not allowing agents to call customers after 7 PM IST. Please fix this.',
    priority: 'high' as CasePriority,
  },
] as const;

export function NewCaseComposer({ onCreated }: { onCreated: () => void }): React.JSX.Element {
  const navigate = useNavigate();
  const createCaseMutation = useCreateCase();
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [priority, setPriority] = React.useState<CasePriority>('medium');
  const [formError, setFormError] = React.useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setFormError(null);
    const parsed = createCaseRequestSchema.safeParse({ title, description, priority });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid case input');
      return;
    }

    createCaseMutation.mutate(parsed.data, {
      onSuccess: (created) => {
        setTitle('');
        setDescription('');
        setPriority('medium');
        onCreated();
        navigate(`/cases/${created.id}`);
      },
      onError: (err) => setFormError(err.message),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Report a Problem or Requirement</CardTitle>
        <CardDescription>
          Start with a plain-English description or pick a demo scenario below.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Quick fill:
          </span>
          {CASE_TEMPLATES.map((tpl) => (
            <Button
              key={tpl.label}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setTitle(tpl.title);
                setDescription(tpl.description);
                setPriority(tpl.priority);
              }}
            >
              {tpl.label}
            </Button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="case-title" className="text-sm font-medium">
              Title
            </label>
            <input
              id="case-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Collection dashboard numbers mismatch daily export"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="case-description" className="text-sm font-medium">
              Description
            </label>
            <textarea
              id="case-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe expected vs actual behavior or the underlying business goal..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="case-priority" className="text-sm font-medium">
              Priority
            </label>
            <select
              id="case-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as CasePriority)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {CASE_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {formError ? (
            <p className="text-sm text-destructive" role="alert">
              {formError}
            </p>
          ) : null}

          <Button type="submit" disabled={createCaseMutation.isPending}>
            {createCaseMutation.isPending ? 'Creating & Starting Agent...' : 'Create Case'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
