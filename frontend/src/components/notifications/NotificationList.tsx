import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeftRight, Bell, CalendarCheck, CalendarPlus, Check, ChevronRight, ImageOff, KeyRound, LogOut, Store, Sun, UserCheck, UserMinus, X, Megaphone } from "lucide-react";
import clsx from "clsx";
import { useMarkRead } from "../../hooks/useNotifications";
import { useHolidayBookingAction, useHolidayRequests } from "../../hooks/useHolidays";
import { useCrossStoreRequests, useDecideCrossStoreRequest } from "../../hooks/useShifts";
import { usePermissions } from "../../hooks/usePermissions";
import { groupHolidays } from "../../lib/holidayGroups";
import { askDeclineReason } from "../../lib/declineHoliday";
import { formatDayRange, isSameDay } from "../../lib/dateUtils";
import { Button } from "../ui/Button";
import type { Notification } from "../../types";

type Look = { icon: typeof Bell; tile: string };
export const looks: Record<string, Look> = {
  ROTA_PUBLISHED: { icon: CalendarCheck, tile: "bg-iris-soft text-iris" },
  SHIFT_ADDITIONAL: { icon: CalendarPlus, tile: "bg-ok-soft text-ok" },
  SHIFT_COVER: { icon: AlertCircle, tile: "bg-warn-soft text-warn" },
  LEFT_EARLY: { icon: LogOut, tile: "bg-warn-soft text-warn" },
  PHOTO_REMOVED: { icon: ImageOff, tile: "bg-line-soft text-fg-2" },
  SHIFT_CLAIMED: { icon: UserCheck, tile: "bg-ok-soft text-ok" },
  SWAP_REQUEST: { icon: ArrowLeftRight, tile: "bg-line-soft text-fg-2" },
  SWAP_ACCEPTED: { icon: ArrowLeftRight, tile: "bg-line-soft text-fg-2" },
  SWAP_COMPLETED: { icon: ArrowLeftRight, tile: "bg-ok-soft text-ok" },
  SWAP_REJECTED: { icon: ArrowLeftRight, tile: "bg-bad-soft text-bad" },
  HOLIDAY_REQUEST: { icon: Sun, tile: "bg-iris-soft text-iris" },
  HOLIDAY_NOTICE: { icon: Sun, tile: "bg-iris-soft text-iris" },
  HOLIDAY_APPROVED: { icon: Sun, tile: "bg-ok-soft text-ok" },
  HOLIDAY_REJECTED: { icon: Sun, tile: "bg-bad-soft text-bad" },
  CROSS_STORE_REQUEST: { icon: Store, tile: "bg-line-soft text-fg-2" },
  CROSS_STORE_DECISION: { icon: Store, tile: "bg-line-soft text-fg-2" },
  PASSWORD_RESET_REQUEST: { icon: KeyRound, tile: "bg-warn-soft text-warn" },
  STAFF_LEFT: { icon: UserMinus, tile: "bg-warn-soft text-warn" },
  // From the people who run Rota
  ANNOUNCEMENT: { icon: Megaphone, tile: "bg-iris-soft text-iris-ink" },
};
export const fallback: Look = { icon: Bell, tile: "bg-line-soft text-fg-2" };

// Where each kind of notification takes you
export function linkFor(n: Notification, isManager: boolean): string | null {
  const d = (n.data ?? {}) as Record<string, string>;
  switch (d.type) {
    case "ROTA_PUBLISHED":
    case "SHIFT_ADDITIONAL":
    case "SWAP_COMPLETED":
      return "/my-shifts";
    case "SHIFT_COVER":
      return "/shift-pot";
    case "PHOTO_REMOVED":
      return "/settings#profile";
    case "LEFT_EARLY":
      return isManager ? "/manager/timesheets" : null;
    case "HOLIDAY_APPROVED":
    case "HOLIDAY_REJECTED":
      return "/holidays";
    case "HOLIDAY_REQUEST":
    case "CROSS_STORE_REQUEST":
      return isManager ? "/requests" : "/holidays";
    case "HOLIDAY_NOTICE":
    case "CROSS_STORE_DECISION":
    case "SHIFT_CLAIMED":
      return "/calendar";
    case "STAFF_LEFT":
      return isManager ? "/shift-pot" : null;
    case "PASSWORD_RESET_REQUEST":
      return d.requestUserId ? `/manager/employees?reset=${d.requestUserId}` : "/manager/employees";
    default:
      return null;
  }
}

export function groupLabel(date: Date) {
  const now = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, now)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";
  if (now.getTime() - date.getTime() < 7 * 86400000) return "This week";
  return "Earlier";
}

export function when(date: Date) {
  const now = new Date();
  if (isSameDay(date, now)) return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (now.getTime() - date.getTime() < 7 * 86400000) return date.toLocaleDateString("en-GB", { weekday: "short" });
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

interface NotificationListProps {
  notifications: Notification[];
  // Tighter rows for the desktop pop-over
  compact?: boolean;
  onNavigate?: () => void;
}

// Notifications grouped by day, with an icon for each kind, a link to what it's about, and
// approve/decline right there for requests that are still waiting
export function NotificationList({ notifications, compact, onNavigate }: NotificationListProps) {
  const navigate = useNavigate();
  const markRead = useMarkRead();
  const { isManager, canManageStaff } = usePermissions();
  const { data: pending } = useHolidayRequests("PENDING");
  const { data: crossStore } = useCrossStoreRequests(isManager);
  const bookingAction = useHolidayBookingAction();
  const decideStore = useDecideCrossStoreRequest();

  // The pending booking a holiday notification points at, if it's still waiting and theirs to decide
  const bookings = useMemo(() => groupHolidays((pending ?? []).filter((h) => h.canDecide)), [pending]);
  const bookingFor = (id?: string) => (id ? bookings.find((b) => b.ids.includes(id)) : undefined);
  const storeRequest = (shiftId?: string) => (shiftId ? crossStore?.find((r) => r.id === shiftId) : undefined);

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
    <div>
      {groups.map((g) => (
        <section key={g.label}>
          <h3 className={clsx("bg-canvas/70 px-4 text-[12px] font-semibold text-fg-3 sm:px-5", compact ? "py-1.5" : "py-2")}>{g.label}</h3>
          <ul className="divide-y divide-line-soft">
            {g.items.map((n) => {
              const d = (n.data ?? {}) as Record<string, string>;
              const look = looks[d.type] ?? fallback;
              const Icon = look.icon;
              const link = linkFor(n, canManageStaff);
              const booking = d.type === "HOLIDAY_REQUEST" ? bookingFor(d.holidayRequestId) : undefined;
              const store = d.type === "CROSS_STORE_REQUEST" ? storeRequest(d.shiftId) : undefined;
              const open = () => {
                if (!n.read) markRead.mutate(n.id);
                if (link) {
                  navigate(link);
                  onNavigate?.();
                }
              };
              return (
                <li key={n.id} className={clsx("relative", !n.read && "bg-iris-soft/35")}>
                  <button
                    type="button"
                    onClick={open}
                    className={clsx("flex w-full gap-3 px-4 text-left transition-colors hover:bg-canvas/80 sm:px-5", compact ? "py-3" : "py-3.5")}
                  >
                    <span className={clsx("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[9px]", look.tile)}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className={clsx("min-w-0 flex-1 truncate text-sm text-fg", !n.read && "font-semibold")}>
                          {n.title}
                          {!n.read && <span className="sr-only"> (unread)</span>}
                        </span>
                        <span className="tnum flex-shrink-0 text-xs text-fg-3">{when(new Date(n.createdAt))}</span>
                      </span>
                      <span className={clsx("block text-[13px] text-fg-2", compact && "line-clamp-2")}>{n.body}</span>
                    </span>
                    {link && !booking && !store && <ChevronRight className="mt-2 h-4 w-4 flex-shrink-0 text-fg-3" aria-hidden="true" />}
                  </button>
                  {(booking || store) && (
                    <div className="flex gap-2 px-4 pb-3 pl-[60px] sm:px-5 sm:pl-[64px]">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          if (booking) {
                            const reason = await askDeclineReason(booking.user?.firstName ?? "this", formatDayRange(booking.start, booking.end));
                            if (reason === null) return;
                            bookingAction.mutate({ ids: booking.ids, action: "decide-reject", reason: reason || undefined });
                          }
                          if (store) decideStore.mutate({ id: store.id, approve: false });
                          if (!n.read) markRead.mutate(n.id);
                        }}
                      >
                        <X className="h-3.5 w-3.5" /> Decline
                      </Button>
                      <Button
                        size="sm"
                        variant="dark"
                        onClick={() => {
                          if (booking) bookingAction.mutate({ ids: booking.ids, action: "decide-approve" });
                          if (store) decideStore.mutate({ id: store.id, approve: true });
                          if (!n.read) markRead.mutate(n.id);
                        }}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2.4} /> Approve{booking && booking.days > 1 ? ` ${booking.days} days` : ""}
                      </Button>
                    </div>
                  )}
                  {!n.read && <span className="absolute left-1.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-iris sm:left-2" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
