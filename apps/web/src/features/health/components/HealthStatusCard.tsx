import { Activity, Database, RefreshCw } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useHealthStatus } from '../hooks/useHealthStatus';

export function HealthStatusCard(): React.JSX.Element {
  const { data, isLoading, isError, error, refetch, isFetching } = useHealthStatus();

  const statusBadge = isLoading ? (
    <Badge variant="secondary">Checking...</Badge>
  ) : isError || data?.status !== 'ok' ? (
    <Badge variant="destructive">Degraded</Badge>
  ) : (
    <Badge variant="success">Healthy</Badge>
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            Platform Health
          </CardTitle>
          <CardDescription>Live API and PostgreSQL + pgvector readiness probe</CardDescription>
        </div>
        {statusBadge}
      </CardHeader>
      <CardContent className="space-y-4">
        {isError ? (
          <p className="text-sm text-destructive" role="alert">
            Unable to reach API health endpoint: {error.message}
          </p>
        ) : data ? (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-md border p-3">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                Database
              </dt>
              <dd className="mt-1 font-medium">
                {data.database.status === 'up' ? 'Connected' : 'Disconnected'}
                {typeof data.database.latencyMs === 'number'
                  ? ` (${data.database.latencyMs} ms)`
                  : ''}
              </dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">pgvector Extension</dt>
              <dd className="mt-1 font-medium">
                {data.database.pgvector ? 'Enabled' : 'Not detected'}
              </dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Request ID</dt>
              <dd className="mt-1 truncate font-mono text-xs">{data.requestId}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Querying /api/v1/health...</p>
        )}

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-muted-foreground">
            {data ? `Last checked: ${new Date(data.timestamp).toLocaleTimeString()}` : ''}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
