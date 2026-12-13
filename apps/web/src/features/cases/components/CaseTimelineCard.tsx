import type { TimelineItem } from '@resolveai/shared';
import { Clock, GitCommitHorizontal } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';

export function CaseTimelineCard({ timeline }: { timeline: TimelineItem[] }): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
          Case Timeline &amp; Audit Trail
        </CardTitle>
        <CardDescription>
          Chronological log of messages, state transitions, decisions, facts, and evidence.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {timeline.length === 0 ? (
          <p className="text-sm text-muted-foreground">No timeline events recorded yet.</p>
        ) : (
          <ol className="space-y-4">
            {timeline.map((item) => (
              <li key={item.id} className="flex gap-3 border-l-2 border-border pl-4">
                <GitCommitHorizontal
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="outline">{item.kind}</Badge>
                    <span className="font-medium text-foreground">{item.title}</span>
                    <span className="text-muted-foreground">by {item.actorRole}</span>
                    <span className="text-muted-foreground">
                      • {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{item.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
