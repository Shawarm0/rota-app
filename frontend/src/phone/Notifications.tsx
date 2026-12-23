import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Check, ChevronRight } from "lucide-react";
import clsx from "clsx";
import { PhonePage, BarButton, PhoneEmpty, PhoneLoading } from "./ui";
import { SwipeRow } from "./SwipeRow";
import { looks, fallback, linkFor, groupLabel, when } from "../components/notifications/NotificationList";
import { useNotifications, useMarkAllRead, useMarkRead } from "../hooks/useNotifications";
import { useHolidayRequests } from "../hooks/useHolidays";
import { usePermissions } from "../hooks/usePermissions";
import { groupHolidays } from "../lib/holidayGroups";
import type { Notification } from "../types";

// Notifications by day. Tap one to open what it's about; swipe right to mark it read.
export function PhoneNotifications() {
  const navigate = useNavigate();
  const { data, isLoading } = useNotifications();
  const markAllRead = useMarkAllRead();
  const markRead = useMarkRead();
  const { canManageStaff } = usePermissions();
  const { data: pending } = useHolidayRequests("PENDING");
  const notifications = useMemo(() => data?.notifications ?? [], [data]);
  const unread = notifications.filter((n) => !n.read).length;
  const bookings = useMemo(() => groupHolidays((pending ?? []).filter((h) => h.canDecide)), [pending]);

  // On phones some links go to the page for that one thing
  const phoneLink = (n: Notification) => {
    const d = (n.data ?? {}) as Record<string, string>;
    if (d.type === "PHOTO_REMOVED") return "/settings/profile";
    if (d.type === "HOLIDAY_REQUEST" && canManageStaff) {
      const b = bookings.find((x) => x.ids.includes(d.holidayRequestId));
      if (b) return `/requests/holiday-${b.key}`;
    }
    if (d.type === "CROSS_STORE_REQUEST" && canManageStaff && d.shiftId) return `/requests/store-${d.shiftId}`;
    return linkFor(n, canManageStaff);
  };

  const groups = useMemo(() => {
    const out: { label: string; items: Notification[] }[] = [];
    for (const n of notifications) {
      const label = groupLabel(new Date(n.createdAt));
      const last = out[out.length - 1];
      if (last?.label === label) last.items.push(n);
      else out.push({ label, items: [n] });
    }
    return out;
  }, [notifications]);

  return (
    <PhonePage
      title="Notifications"
      subtitle={unread ? `${unread} unread` : undefined}
      right={
        unread > 0 && (
          <BarButton onClick={() => markAllRead.mutate()} disabled={markAllRead.isPending}>
            Read all
          </BarButton>
        )
      }
    >
      {isLoading ? (
        <PhoneLoading rows={6} />
      ) : !notifications.length ? (
        <PhoneEmpty icon={Bell} title="No notifications">
          You're all caught up.
        </PhoneEmpty>
      ) : (
        groups.map((g) => (
          <section key={g.label} className="mb-5">
            <h2 className="px-1 pb-1.5 text-[15px] font-semibold">{g.label}</h2>
            <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
              {g.items.map((n) => {
                const d = (n.data ?? {}) as Record<string, string>;
                const look = looks[d.type] ?? fallback;
                const Icon = look.icon;
                const link = phoneLink(n);
                return (
                  <SwipeRow key={n.id} leading={n.read ? undefined : { label: "Read", icon: Check, tone: "iris", onAction: () => markRead.mutate(n.id) }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!n.read) markRead.mutate(n.id);
                        if (link) navigate(link);
                      }}
                      className="relative flex w-full gap-3 bg-white px-4 py-3 text-left active:bg-line-soft"
                    >
                      {!n.read && <span className="absolute left-1.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-iris" aria-hidden="true" />}
                      <span className={clsx("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px]", look.tile)}>
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className={clsx("min-w-0 flex-1 truncate text-[15px]", !n.read && "font-semibold")}>
                            {n.title}
                            {!n.read && <span className="sr-only"> (unread)</span>}
                          </span>
                          <span className="tnum flex-shrink-0 text-[13px] text-fg-3">{when(new Date(n.createdAt))}</span>
                        </span>
                        <span className="line-clamp-3 block text-[14px] leading-[19px] text-fg-2">{n.body}</span>
                      </span>
                      {link && <ChevronRight className="mt-2.5 h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />}
                    </button>
                  </SwipeRow>
                );
              })}
            </div>
          </section>
        ))
      )}
    </PhonePage>
  );
}
