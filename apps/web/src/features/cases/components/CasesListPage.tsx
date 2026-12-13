import type { CaseState } from '@resolveai/shared';
import { FolderPlus, Inbox, Search } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCasesList } from '../hooks/useCases';
import { NewCaseComposer } from './NewCaseComposer';

const FILTER_STATES: ReadonlyArray<'all' | CaseState> = [
  'all',
  'intake',
  'investigating',
  'specifying',
  'awaiting_approval',
  'in_delivery',
  'verifying',
  'escalated',
  'closed',
];

export function CasesListPage(): React.JSX.Element {
  const { data, isLoading, isError, error } = useCasesList();
  const [showForm, setShowForm] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [stateFilter, setStateFilter] = React.useState<'all' | CaseState>('all');

  const filteredCases = (data?.cases ?? []).filter((item) => {
    if (stateFilter !== 'all' && item.state !== stateFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.caseNumber.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cases</h1>
          <p className="text-sm text-muted-foreground">
            Describe problems or product goals in plain language; ResolveAI guides them to verified
            closure.
          </p>
        </div>
        <Button onClick={() => setShowForm((prev) => !prev)}>
          <FolderPlus className="h-4 w-4" aria-hidden="true" />
          {showForm ? 'Cancel' : 'New Case'}
        </Button>
      </div>

      {showForm ? <NewCaseComposer onCreated={() => setShowForm(false)} /> : null}

      <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search
            className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            aria-label="Filter cases"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by case number, title, or keyword..."
            className="w-full rounded-md border border-input bg-background py-1.5 pl-8 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTER_STATES.map((st) => (
            <Button
              key={st}
              size="sm"
              variant={stateFilter === st ? 'default' : 'ghost'}
              onClick={() => setStateFilter(st)}
            >
              {st}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading cases...</p>
      ) : isError ? (
        <p className="text-sm text-destructive" role="alert">
          Failed to load cases: {error.message}
        </p>
      ) : filteredCases.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">No matching cases</p>
            <p className="text-xs text-muted-foreground">
              Adjust your search/filter above or click New Case to start.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredCases.map((item) => (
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
