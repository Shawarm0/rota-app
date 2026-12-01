import { type RefObject } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { Popover } from "../ui/Popover";
import { ListSkeleton } from "../ui/Skeleton";
import { NotificationList } from "./NotificationList";
import { useMarkAllRead, useNotifications } from "../../hooks/useNotifications";

// Desktop: the latest notifications in a panel beside the sidebar, without leaving the page
export function NotificationsPopover({ open, onClose, anchorRef }: { open: boolean; onClose: () => void; anchorRef: RefObject<HTMLElement | null> }) {
  const { data, isLoading } = useNotifications();
  const markAllRead = useMarkAllRead();
  const notifications = (data?.notifications ?? []).slice(0, 12);
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <Popover open={open} onClose={onClose} anchorRef={anchorRef} side="right" label="Notifications" className="flex max-h-[min(640px,calc(100dvh-16px))] w-[400px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 className="text-[15px] font-semibold">Notifications</h2>
        {unread > 0 && (
          <button type="button" onClick={() => markAllRead.mutate()} className="text-[13px] font-medium text-iris hover:text-iris-hover">
            Mark all read
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <ListSkeleton rows={4} />
        ) : notifications.length ? (
          <NotificationList notifications={notifications} compact onNavigate={onClose} />
        ) : (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <Bell className="h-6 w-6 text-fg-3" />
            <p className="mt-2 text-sm font-medium">You're all caught up</p>
          </div>
        )}
      </div>
      <Link to="/notifications" onClick={onClose} className="border-t border-line py-3 text-center text-[13px] font-medium text-iris hover:bg-canvas">
        See all notifications
      </Link>
    </Popover>
  );
}
