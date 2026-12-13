import { adminCreateUserRequestSchema, USER_ROLES, type UserRole } from '@resolveai/shared';
import { Shield, UserPlus, Users } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCreateTeamUser, useCurrentUser, useTeamUsers } from '../hooks/useAuth';

export function TeamAccountsPage(): React.JSX.Element {
  const { data: user } = useCurrentUser();
  const isAdmin = user?.role === 'admin';
  const { data, isLoading, isError, error } = useTeamUsers(isAdmin);
  const createMutation = useCreateTeamUser();

  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [role, setRole] = React.useState<UserRole>('engineer');
  const [msg, setMsg] = React.useState<string | null>(null);
  const [errMsg, setErrMsg] = React.useState<string | null>(null);

  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive" role="alert">
          Admin role required to view or provision team accounts.
        </CardContent>
      </Card>
    );
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMsg(null);
    setErrMsg(null);
    const parsed = adminCreateUserRequestSchema.safeParse({ name, email, password, role });
    if (!parsed.success) {
      setErrMsg(parsed.error.issues[0]?.message ?? 'Invalid account fields');
      return;
    }
    createMutation.mutate(parsed.data, {
      onSuccess: (created) => {
        setMsg(`Created ${created.role} account for ${created.email}`);
        setName('');
        setEmail('');
        setPassword('');
      },
      onError: (err) => setErrMsg(err.message),
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            Create Team / Role Account
          </CardTitle>
          <CardDescription>
            Provision Engineers, Product Managers, Approvers, Requesters, or Admins.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3 text-sm">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              className="w-full rounded-md border border-input bg-background px-3 py-2"
              required
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="w-full rounded-md border border-input bg-background px-3 py-2"
              required
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Temporary password (8+ chars)"
              className="w-full rounded-md border border-input bg-background px-3 py-2"
              required
            />
            <div className="space-y-1">
              <label htmlFor="team-role" className="text-xs font-medium">
                Assigned Role
              </label>
              <select
                id="team-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-md border border-input bg-background px-3 py-2"
              >
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            {errMsg ? <p className="text-xs text-destructive">{errMsg}</p> : null}
            {msg ? <p className="text-xs text-emerald-700">{msg}</p> : null}
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create Account'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            Team Directory ({data?.users.length ?? 0})
          </CardTitle>
          <CardDescription>Active ResolveAI accounts and RBAC roles.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading accounts...</p>
          ) : isError ? (
            <p className="text-sm text-destructive">{error.message}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data?.users.map((u) => (
                <li key={u.id} className="flex items-center justify-between rounded border p-2.5">
                  <div>
                    <p className="font-medium">{u.name}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </div>
                  <Badge variant="outline">
                    <Shield className="mr-1 h-3 w-3" aria-hidden="true" />
                    {u.role}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
