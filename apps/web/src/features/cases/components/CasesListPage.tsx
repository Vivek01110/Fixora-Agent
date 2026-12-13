import { CASE_PRIORITIES, createCaseRequestSchema, type CasePriority } from '@resolveai/shared';
import { FolderPlus, Inbox } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCasesList, useCreateCase } from '../hooks/useCases';

export function CasesListPage(): React.JSX.Element {
  const { data, isLoading, isError, error } = useCasesList();
  const createCaseMutation = useCreateCase();

  const [showForm, setShowForm] = React.useState(false);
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
      onSuccess: () => {
        setTitle('');
        setDescription('');
        setPriority('medium');
        setShowForm(false);
      },
      onError: (err) => {
        setFormError(err.message);
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cases</h1>
          <p className="text-sm text-muted-foreground">
            Track reported problems, investigations, and audited state transitions.
          </p>
        </div>
        <Button onClick={() => setShowForm((prev) => !prev)}>
          <FolderPlus className="h-4 w-4" aria-hidden="true" />
          {showForm ? 'Cancel' : 'New Case'}
        </Button>
      </div>

      {showForm ? (
        <Card>
          <CardHeader>
            <CardTitle>Report a Problem or Requirement</CardTitle>
            <CardDescription>New cases begin in intake and log an initial audit event.</CardDescription>
          </CardHeader>
          <CardContent>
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
                {createCaseMutation.isPending ? 'Creating...' : 'Create Case'}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading cases...</p>
      ) : isError ? (
        <p className="text-sm text-destructive" role="alert">
          Failed to load cases: {error.message}
        </p>
      ) : data && data.cases.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">No visible cases yet</p>
            <p className="text-xs text-muted-foreground">
              Create a new case above to begin intake.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {data?.cases.map((item) => (
            <Link key={item.id} to={`/cases/${item.id}`} className="block">
              <Card className="transition-colors hover:border-primary/50">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">
                        {item.caseNumber}
                      </span>
                      <Badge variant="outline">{item.state}</Badge>
                      <Badge variant="secondary">{item.priority}</Badge>
                    </div>
                    <CardTitle className="text-base">{item.title}</CardTitle>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </CardHeader>
                <CardContent>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Requester: {item.requesterName}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
