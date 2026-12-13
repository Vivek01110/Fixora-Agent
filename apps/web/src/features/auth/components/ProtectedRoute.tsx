import * as React from 'react';
import { Navigate } from 'react-router-dom';
import { useCurrentUser } from '../hooks/useAuth';

export function ProtectedRoute({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { data: user, isLoading } = useCurrentUser();

  if (isLoading) {
    return (
      <div className="py-12 text-sm text-muted-foreground" role="status">
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
