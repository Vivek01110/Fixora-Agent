import { loginRequestSchema } from '@resolveai/shared';
import { KeyRound } from 'lucide-react';
import * as React from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCurrentUser, useLogin } from '../hooks/useAuth';

const DEMO_ACCOUNTS = [
  { label: 'Requester', email: 'requester@resolveai.local' },
  { label: 'Engineer', email: 'engineer@resolveai.local' },
  { label: 'PM', email: 'pm@resolveai.local' },
  { label: 'Approver', email: 'approver@resolveai.local' },
  { label: 'Admin', email: 'admin@resolveai.local' },
] as const;

export function LoginPage(): React.JSX.Element {
  const navigate = useNavigate();
  const { data: currentUser } = useCurrentUser();
  const loginMutation = useLogin();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  if (currentUser) {
    return <Navigate to="/cases" replace />;
  }

  const submitCredentials = (targetEmail: string, targetPassword: string): void => {
    setFormError(null);
    const parsed = loginRequestSchema.safeParse({ email: targetEmail, password: targetPassword });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid credentials');
      return;
    }

    loginMutation.mutate(parsed.data, {
      onSuccess: () => navigate('/cases'),
      onError: (error) => setFormError(error.message),
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    submitCredentials(email, password);
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" aria-hidden="true" />
            Sign in to ResolveAI
          </CardTitle>
          <CardDescription>
            Authenticate to report issues as a requester or investigate, specify, and approve as a
            team member.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="requester@resolveai.local"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="text-sm font-medium">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                required
              />
            </div>

            {formError ? (
              <p className="text-sm text-destructive" role="alert">
                {formError}
              </p>
            ) : null}

            <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
              {loginMutation.isPending ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-muted-foreground">
            New user?{' '}
            <Link to="/signup" className="font-medium text-primary underline-offset-4 hover:underline">
              Create a requester account
            </Link>
          </p>

          <div className="mt-5 space-y-2 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Quick Local Demo Sign-In (Seeded Roles)</p>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map((acct) => (
                <Button
                  key={acct.email}
                  size="sm"
                  variant="outline"
                  disabled={loginMutation.isPending}
                  onClick={() => submitCredentials(acct.email, 'ResolveAI!123')}
                >
                  {acct.label}
                </Button>
              ))}
            </div>
            <p>
              <code>requester@resolveai.local</code>, <code>pm@resolveai.local</code>,{' '}
              <code>engineer@resolveai.local</code>, <code>approver@resolveai.local</code>,{' '}
              <code>admin@resolveai.local</code>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
