import { Bell, Check } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { useMarkNotificationRead, useMyNotifications } from '../hooks/useAuth';

export function NotificationsBell(): React.JSX.Element {
  const { data: items = [] } = useMyNotifications(true);
  const markRead = useMarkNotificationRead();
  const [open, setOpen] = React.useState(false);

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="sm"
        aria-label="In-app notifications"
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
            {unreadCount}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-80 rounded-md border bg-card p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <span>Notifications ({unreadCount} unread)</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          {items.length === 0 ? (
            <p className="text-xs text-muted-foreground">No notifications yet.</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto text-xs">
              {items.map((n) => (
                <li
                  key={n.id}
                  className={`rounded border p-2 ${n.isRead ? 'opacity-65' : 'bg-muted/40'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/cases/${n.caseId}`}
                      onClick={() => setOpen(false)}
                      className="font-medium text-foreground hover:underline"
                    >
                      {n.title}
                    </Link>
                    {!n.isRead ? (
                      <button
                        type="button"
                        onClick={() => markRead.mutate(n.id)}
                        aria-label="Mark notification read"
                        className="text-primary hover:underline"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-muted-foreground">{n.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
