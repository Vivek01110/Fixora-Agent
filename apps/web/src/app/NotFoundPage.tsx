import * as React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';

export function NotFoundPage(): React.JSX.Element {
  return (
    <div className="flex flex-col items-start gap-4 py-12">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-sm text-muted-foreground">
        The requested route does not exist in this ResolveAI workspace.
      </p>
      <Link to="/">
        <Button variant="outline">Back to Overview</Button>
      </Link>
    </div>
  );
}
