import { Bell, CheckCheck } from "lucide-react";
import { TopBar } from "../components/layout/TopBar";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ListSkeleton } from "../components/ui/Skeleton";
import { NotificationList } from "../components/notifications/NotificationList";
import { useNotifications, useMarkAllRead } from "../hooks/useNotifications";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { PhoneNotifications } from "../phone/Notifications";

function NotificationsPageDesktop() {
  const { data, isLoading } = useNotifications();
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
          <Card padding={false} className="overflow-hidden">
            <ListSkeleton rows={6} />
          </Card>
        ) : !notifications.length ? (
          <Card>
            <EmptyState icon={Bell} title="No notifications" description="You're all caught up." />
          </Card>
        ) : (
          <Card padding={false} className="overflow-hidden">
            <NotificationList notifications={notifications} />
          </Card>
        )}
      </div>
    </>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function NotificationsPage() {
  const isDesktop = useIsDesktop();
  return isDesktop ? <NotificationsPageDesktop /> : <PhoneNotifications />;
}
