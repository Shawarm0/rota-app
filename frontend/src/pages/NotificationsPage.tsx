import { TopBar } from "../components/layout/TopBar";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Spinner } from "../components/ui/Spinner";
import { EmptyState } from "../components/ui/EmptyState";
import { useNotifications, useMarkRead, useMarkAllRead } from "../hooks/useNotifications";
import { Bell, CheckCheck } from "lucide-react";
import clsx from "clsx";

export function NotificationsPage() {
  const { data, isLoading } = useNotifications();
  const markRead = useMarkRead();
  const markAllRead = useMarkAllRead();

  const notifications = data?.notifications || [];
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <>
      <TopBar
        title="Notifications"
        subtitle={unread ? `${unread} unread` : undefined}
        actions={
          unread > 0 && (
            <Button variant="secondary" onClick={() => markAllRead.mutate()} loading={markAllRead.isPending}>
              <CheckCheck className="h-4 w-4" />
              Mark all read
            </Button>
          )
        }
      />
      <div className="max-w-[880px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {isLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : !notifications.length ? (
          <Card>
            <EmptyState icon={Bell} title="No notifications" description="You're all caught up." />
          </Card>
        ) : (
          <Card padding={false} className="divide-y divide-line-soft overflow-hidden">
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                className={clsx(
                  "flex w-full gap-3 px-4 py-3.5 text-left transition-colors sm:px-5",
                  n.read ? "hover:bg-gray-50" : "bg-iris-soft/40 hover:bg-iris-soft/70",
                )}
                onClick={() => {
                  if (!n.read) markRead.mutate(n.id);
                }}
              >
                <span className={clsx("mt-1.5 h-2 w-2 flex-shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-iris")} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className={clsx("block text-sm text-fg", !n.read && "font-semibold")}>
                    {n.title}
                    {!n.read && <span className="sr-only"> (unread)</span>}
                  </span>
                  <span className="block text-sm text-fg-2">{n.body}</span>
                </span>
                <span className="tnum flex-shrink-0 text-xs text-fg-3">
                  {new Date(n.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  <br />
                  {new Date(n.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </button>
            ))}
          </Card>
        )}
      </div>
    </>
  );
}
