import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CalendarDays, Check, ChevronRight, Plus, Sun, Trash2, X } from "lucide-react";
import { PhonePage, BarButton, Group, Row, PhoneEmpty, PhoneLoading, Pill, BigButton } from "./ui";
import { SwipeRow } from "./SwipeRow";
import { useGoBack } from "./nav";
import { Segmented } from "../components/ui/Segmented";
import { Avatar } from "../components/ui/Avatar";
import { StorePicker } from "../components/layout/StorePicker";
import { useHolidayBookings, MonthOverview, RequestHolidayModal, EditHolidayModal, STATUS_LABELS } from "../pages/HolidaysPage";
import { useAuthStore } from "../stores/authStore";
import { formatDayRange, fromDateString } from "../lib/dateUtils";
import type { HolidayBooking } from "../lib/holidayGroups";
import type { HolidayStatus } from "../types";
import { term } from "../lib/terms";

type Tab = "pending" | "upcoming" | "history";
const TONE: Record<HolidayStatus, "warn" | "ok" | "bad" | "gray"> = { PENDING: "warn", APPROVED: "ok", REJECTED: "bad", CANCELLED: "gray" };

function useBooksHolidays() {
  const role = useAuthStore((s) => s.user?.role);
  return role === "EMPLOYEE" || role === "MANAGER";
}

// Holidays as a list: what's waiting, what's coming up, and what's past. Each opens its own page;
// people who decide can swipe to approve or decline.
export function PhoneHolidays() {
  const { isLoading, bookings, lists, act, canDecide, name, isManager, isAssistantManager, myId } = useHolidayBookings();
  const books = useBooksHolidays();
  const [tab, setTab] = useState<Tab | null>(null);
  const [asking, setAsking] = useState(false);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!params.get("request")) return;
    setAsking(true);
    setParams({}, { replace: true });
  }, [params, setParams]);

  const active: Tab = tab ?? (lists.pending.length ? "pending" : "upcoming");
  const shown = lists[active];
  const decides = (b: HolidayBooking) => canDecide(b) && (isManager || (isAssistantManager && b.status === "PENDING"));

  return (
    <PhonePage
      title="Holidays"
      subtitle={isLoading ? undefined : lists.pending.length ? `${lists.pending.length} waiting for a decision` : `${lists.upcoming.length} coming up`}
      right={
        books && (
          <BarButton label="Request a holiday" onClick={() => setAsking(true)}>
            <Plus />
          </BarButton>
        )
      }
      header={
        <div className="flex flex-col gap-3">
          <Segmented<Tab>
            label="Show"
            className="flex w-full"
            value={active}
            onChange={setTab}
            options={[
              { value: "pending", label: `Pending${lists.pending.length ? ` ${lists.pending.length}` : ""}` },
              { value: "upcoming", label: "Upcoming" },
              { value: "history", label: "History" },
            ]}
          />
          <StorePicker screen="holidays" className="self-start" />
        </div>
      }
    >
      <Group>
        <Row icon={CalendarDays} to="/holidays/whos-off" title="Who's off" subtitle="The month at a glance" />
      </Group>
      {isLoading ? (
        <PhoneLoading rows={4} />
      ) : !shown.length ? (
        <PhoneEmpty icon={Sun} title={active === "pending" ? "Nothing waiting" : active === "upcoming" ? "No holidays coming up" : "No past holidays"}>
          {active === "pending" ? "New requests show here until they're decided." : "Approved holidays show here."}
        </PhoneEmpty>
      ) : (
        <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
          {shown.map((b) => {
            const mine = b.userId === myId;
            const canApprove = decides(b) && b.status !== "APPROVED" && b.status !== "CANCELLED";
            const canDecline = decides(b) && b.status !== "REJECTED" && b.status !== "CANCELLED";
            const canCancel = mine && b.status === "PENDING";
            return (
              <SwipeRow
                key={b.key}
                leading={canApprove ? { label: "Approve", icon: Check, tone: "ok", onAction: () => act(b, "approve") } : undefined}
                trailing={
                  canDecline
                    ? { label: "Decline", icon: X, tone: "bad", onAction: () => act(b, "reject") }
                    : canCancel
                      ? { label: "Cancel", icon: X, tone: "gray", onAction: () => act(b, "cancel") }
                      : undefined
                }
              >
                <BookingRow b={b} mine={mine} name={name(b)} />
              </SwipeRow>
            );
          })}
        </div>
      )}
      {lists.pending.some(decides) && active === "pending" && <p className="px-4 pt-2 text-[13px] text-fg-3">Swipe right to approve, left to decline.</p>}
      <RequestHolidayModal open={asking} onClose={() => setAsking(false)} taken={bookings.filter((b) => b.userId === myId && (b.status === "PENDING" || b.status === "APPROVED"))} />
    </PhonePage>
  );
}

function BookingRow({ b, mine, name }: { b: HolidayBooking; mine: boolean; name: string }) {
  const d = fromDateString(b.start);
  return (
    <Link to={`/holidays/${b.key}`} className="flex items-center gap-3 bg-white px-4 py-3 active:bg-line-soft">
      <span className="tnum flex w-11 flex-shrink-0 flex-col items-center rounded-[10px] bg-canvas py-1">
        <span className="text-[11px] font-semibold uppercase text-fg-3">{d.toLocaleDateString("en-GB", { month: "short" })}</span>
        <span className="text-[17px] font-semibold leading-5">{d.getDate()}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold">{mine || !b.user ? formatDayRange(b.start, b.end) : name}</span>
        <span className="tnum block truncate text-[13px] text-fg-3">
          {[mine || !b.user ? null : formatDayRange(b.start, b.end), b.days > 1 ? `${b.days} days` : "1 day", b.reason].filter(Boolean).join(" · ")}
        </span>
      </span>
      <Pill tone={TONE[b.status]}>{STATUS_LABELS[b.status]}</Pill>
      <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />
    </Link>
  );
}

// Who's off this month: the calendar from the desktop page, on its own page
export function PhoneWhosOff() {
  const { bookings, myId } = useHolidayBookings();
  return (
    <PhonePage title="Who's off" large={false} back={{ to: "/holidays", label: "Holidays" }}>
      <div className="[&>div]:border-0 [&>div]:shadow-none">
        <MonthOverview bookings={bookings.filter((b) => b.status === "APPROVED" || b.status === "PENDING")} myId={myId} />
      </div>
    </PhonePage>
  );
}

// One booking: whose, which days, why, and what you can do about it
export function PhoneHoliday() {
  const { key } = useParams();
  // Back to the list, or to it when the page was opened from a link
  const goBack = useGoBack("/holidays");
  const { isLoading, bookings, act, canDecide, name, saveEdit, isManager, isAssistantManager, myId, saving } = useHolidayBookings();
  const [editing, setEditing] = useState<HolidayBooking | null>(null);
  const b = bookings.find((x) => x.key === key);
  const back = { to: "/holidays", label: "Holidays" };

  if (isLoading) {
    return (
      <PhonePage title="Holiday" large={false} back={back}>
        <PhoneLoading rows={3} />
      </PhonePage>
    );
  }
  if (!b) {
    return (
      <PhonePage title="Holiday" large={false} back={back}>
        <PhoneEmpty icon={Sun} title="Holiday not found">
          It may have been deleted, or it's for someone outside your {term.store}.
        </PhoneEmpty>
      </PhonePage>
    );
  }

  const mine = b.userId === myId;
  const decides = canDecide(b) && (isManager || (isAssistantManager && b.status === "PENDING"));
  const canApprove = decides && b.status !== "APPROVED" && b.status !== "CANCELLED";
  const canDecline = decides && b.status !== "REJECTED" && b.status !== "CANCELLED";
  const canCancel = mine && b.status === "PENDING";
  const run = async (action: "approve" | "reject" | "cancel" | "delete") => {
    if (await act(b, action)) goBack();
  };
  const start = fromDateString(b.start);
  const end = fromDateString(b.end);
  const long = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  return (
    <PhonePage
      title={mine ? "Your holiday" : (b.user?.firstName ?? "Holiday")}
      large={false}
      back={back}
      right={canDecide(b) && isManager ? <BarButton onClick={() => setEditing(b)}>Edit</BarButton> : undefined}
      bottom={
        canApprove || canDecline ? (
          <>
            {canDecline && (
              <BigButton tone="plain" onClick={() => run("reject")}>
                Decline
              </BigButton>
            )}
            {canApprove && (
              <BigButton tone="dark" onClick={() => run("approve")}>
                Approve
              </BigButton>
            )}
          </>
        ) : undefined
      }
    >
      {!mine && b.user && (
        <div className="flex items-center gap-3 px-1 pb-4">
          <Avatar userId={b.user.id} firstName={b.user.firstName} lastName={b.user.lastName} size="lg" className="!h-12 !w-12 text-base" />
          <span className="text-[19px] font-semibold">{name(b)}</span>
        </div>
      )}
      <div className="px-1 pb-5">
        <p className="tnum text-[28px] font-bold leading-[34px] tracking-[-0.02em]">{b.days === 1 ? long(start) : `${long(start)} – ${long(end)}`}</p>
        <p className="mt-1 flex items-center gap-2 text-[15px] text-fg-3">
          {b.days === 1 ? "1 day" : `${b.days} days`}
          <Pill tone={TONE[b.status]}>{STATUS_LABELS[b.status]}</Pill>
        </p>
      </div>
      {b.reason && (
        <Group header="Reason">
          <p className="px-4 py-3 text-[15px] text-fg-2">{b.reason}</p>
        </Group>
      )}
      {(canCancel || (canDecide(b) && isManager)) && (
        <Group>
          {canCancel && <Row title="Cancel request" tone="danger" center onClick={() => run("cancel")} />}
          {canDecide(b) && isManager && <Row icon={Trash2} title="Delete holiday" tone="danger" onClick={() => run("delete")} />}
        </Group>
      )}
      <EditHolidayModal
        booking={editing}
        onClose={() => setEditing(null)}
        saving={saving}
        onSave={async (bk, v) => {
          await saveEdit(bk, v);
          setEditing(null);
        }}
      />
    </PhonePage>
  );
}
