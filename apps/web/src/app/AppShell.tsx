import {
  Bot,
  FolderKanban,
  HeartPulse,
  LayoutDashboard,
  LogIn,
  LogOut,
  UserPlus,
  Users,
} from 'lucide-react';
import * as React from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { NotificationsBell } from '@/features/auth/components/NotificationsBell';
import { useCurrentUser, useLogout } from '@/features/auth/hooks/useAuth';
import { cn } from '@/lib/utils';

const BASE_NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/cases', label: 'Cases', icon: FolderKanban },
  { to: '/health', label: 'System Health', icon: HeartPulse },
] as const;

export function AppShell(): React.JSX.Element {
  const { data: user } = useCurrentUser();
  const logoutMutation = useLogout();

  const navItems =
    user?.role === 'admin'
      ? [...BASE_NAV_ITEMS, { to: '/team', label: 'Team Accounts', icon: Users }]
      : BASE_NAV_ITEMS;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <Bot className="h-5 w-5 text-primary" aria-hidden="true" />
            <span className="font-semibold tracking-tight">ResolveAI</span>
            <Badge variant="secondary">Agent Platform</Badge>
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-1">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <NotificationsBell />
                <span className="hidden text-xs text-muted-foreground sm:inline">{user.name}</span>
                <Badge variant="outline">{user.role}</Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => logoutMutation.mutate()}
                  disabled={logoutMutation.isPending}
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Link to="/signup">
                  <Button variant="ghost" size="sm">
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Create account
                  </Button>
                </Link>
                <Link to="/login">
                  <Button variant="outline" size="sm">
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign in
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
