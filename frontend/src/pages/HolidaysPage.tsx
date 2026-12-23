import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Pencil, Plus, Sun, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { Menu } from "../components/ui/Menu";
import { PersonLink } from "../components/people/PersonLink";
import { TopBar } from "../components/layout/TopBar";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { EmptyState } from "../components/ui/EmptyState";
import { Card } from "../components/ui/Card";
import { Segmented } from "../components/ui/Segmented";
import { ListSkeleton } from "../components/ui/Skeleton";
import { DateField, DateRangeCalendar } from "../components/ui/DatePicker";
import { fieldClass } from "../components/ui/styles";
import { RoleGate } from "../components/auth/RoleGate";
import { StorePicker } from "../components/layout/StorePicker";
import { useStoreView } from "../hooks/useStoreView";
import { useTabStores } from "../hooks/useTabStores";
import { useUsers } from "../hooks/useUsers";
import { STAFF_ROLES } from "../types";
import { confirmAction } from "../lib/confirm";
import { askDeclineReason } from "../lib/declineHoliday";
import { useHolidayRequests, useRequestHoliday, useUpdateHoliday, useHolidayBookingAction } from "../hooks/useHolidays";
import { usePermissions } from "../hooks/usePermissions";
import { useAuthStore } from "../stores/authStore";
import * as shiftApi from "../api/shift.api";
import { groupHolidays, bookingDates, type HolidayBooking } from "../lib/holidayGroups";
import { addDays, daysInclusive, formatDayRange, fromDateString, getMonday, isSameDay, toDateString } from "../lib/dateUtils";
import type { HolidayStatus } from "../types";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { PhoneHolidays } from "../phone/Holidays";

const STATUS_STYLES: Record<HolidayStatus, string> = {
  PENDING: "bg-warn-soft text-warn",
  APPROVED: "bg-ok-soft text-ok-ink",
  REJECTED: "bg-bad-soft text-bad",
  CANCELLED: "bg-line-soft text-fg-3",
};

export const STATUS_LABELS: Record<HolidayStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Declined",
  CANCELLED: "Cancelled",
};

const MAX_DAYS = 28;
type Tab = "pending" | "upcoming" | "history";

// Everyone's holidays as bookings, sorted into lists, and what can be done to each. Shared by this page
// and the phone's (src/phone/Holidays).
export function useHolidayBookings() {
  const { data: requests, isLoading } = useHolidayRequests();
  const bookingAction = useHolidayBookingAction();
  const updateMutation = useUpdateHoliday();
  const { isAssistantManager, isManager } = usePermissions();
  const myId = useAuthStore((s) => s.user?.id);
  const today = toDateString(new Date());
  // Managers see the sidebar's store: people based there, plus their own requests
  const { inScope } = useStoreView("holidays");
  const { allowsId } = useTabStores();
  const { data: staff } = useUsers(STAFF_ROLES, isManager || isAssistantManager);
  // A store open in its own tab decides its people's holidays there
  const staffHome = useMemo(() => new Map((staff ?? []).map((u) => [u.id, u.locationId])), [staff]);
  const canDecide = (b: HolidayBooking) => b.canDecide && allowsId(staffHome.get(b.userId));
  const bookings = useMemo(() => {
    const homeOf = new Map((staff ?? []).map((u) => [u.id, u.locationId]));
    const inStore = (requests ?? []).filter((r) => r.userId === myId || !homeOf.has(r.userId) || inScope(homeOf.get(r.userId)));
    return groupHolidays(inStore);
  }, [requests, inScope, staff, myId]);
  const lists = useMemo(() => {
    const byStart = (a: HolidayBooking, b: HolidayBooking) => a.start.localeCompare(b.start);
    return {
      pending: bookings.filter((b) => b.status === "PENDING").sort(byStart),
      upcoming: bookings.filter((b) => b.status === "APPROVED" && b.end >= today).sort(byStart),
      history: bookings
        .filter((b) => (b.status === "APPROVED" && b.end < today) || b.status === "REJECTED" || b.status === "CANCELLED")
        .sort((a, b) => b.start.localeCompare(a.start)),
    };
  }, [bookings, today]);
  const act = async (b: HolidayBooking, action: "approve" | "reject" | "cancel" | "delete") => {
    const span = b.days > 1 ? `${b.days} days` : "day";
    if (action === "delete" || action === "cancel") {
      const ok = await confirmAction({
        title: action === "delete" ? "Delete this holiday?" : "Cancel your request?",
        body: `${formatDayRange(b.start, b.end)}${b.days > 1 ? ` (${b.days} days)` : ""}${action === "delete" ? " will be removed for good." : " will be withdrawn."}`,
        confirmLabel: action === "delete" ? `Delete ${span}` : "Cancel request",
        cancelLabel: "Keep it",
      });
      if (!ok) return false;
    }
    let reason: string | undefined;
    if (action === "reject") {
      const why = await askDeclineReason(b.user?.firstName ?? "this", formatDayRange(b.start, b.end));
      if (why === null) return false;
      reason = why || undefined;
    }
    // Assistant managers decide pending requests through approve/reject
    const viaDecide = !isManager && (action === "approve" || action === "reject");
    bookingAction.mutate({ ids: b.ids, action: viaDecide ? (action === "approve" ? "decide-approve" : "decide-reject") : action, reason });
    return true;
  };

  const name = (b: HolidayBooking) => (b.user ? `${b.user.firstName} ${b.user.lastName}` : "You");

  // A single day can move; a longer booking keeps its days and changes status or reason for all of them
  const saveEdit = async (b: HolidayBooking, { date, reason, status }: EditValues) => {
    for (const id of b.ids) {
      await updateMutation.mutateAsync({
        id,
        data: {
          ...(b.days === 1 && date !== b.start ? { date } : {}),
          reason: reason || null,
          ...(status !== b.status ? { status } : {}),
        },
      });
    }
  };

  return { isLoading, bookings, lists, act, canDecide, name, saveEdit, isManager, isAssistantManager, myId, saving: updateMutation.isPending || bookingAction.isPending };
}

function HolidaysPageDesktop() {
  const { isLoading, bookings, lists, act, canDecide, name, saveEdit, isManager, isAssistantManager, myId, saving } = useHolidayBookings();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<HolidayBooking | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  // From search: /holidays?request=1 opens the request form
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!params.get("request")) return;
    setShowForm(true);
    setParams({}, { replace: true });
  }, [params, setParams]);

  // Open on whatever needs attention first
  const active: Tab = tab ?? (lists.pending.length ? "pending" : "upcoming");
  const shown = lists[active];
  const tabs: { value: Tab; label: string }[] = [
    { value: "pending", label: `Pending${lists.pending.length ? ` ${lists.pending.length}` : ""}` },
    { value: "upcoming", label: "Upcoming" },
    { value: "history", label: "History" },
  ];

  return (
    <>
      <TopBar
        title="Holidays"
        subtitle={isLoading ? undefined : lists.pending.length ? `${lists.pending.length} waiting for a decision` : `${lists.upcoming.length} coming up`}
        actions={
          <>
            <StorePicker screen="holidays" />
            <RoleGate allowedRoles={["EMPLOYEE", "MANAGER"]}>
              <Button onClick={() => setShowForm(true)}>
                <Plus className="h-4 w-4" /> Request holiday
              </Button>
            </RoleGate>
          </>
        }
      />
      <div className="grid max-w-[1280px] gap-4 px-4 pb-10 pt-3 md:px-8 md:pt-0 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-5">
        <Card padding={false} className="overflow-hidden">
          <div className="border-b border-line px-4 py-3 sm:px-5">
            <Segmented label="Show" value={active} onChange={setTab} options={tabs} className="flex w-full sm:inline-flex sm:w-auto" />
          </div>
          {isLoading ? (
            <ListSkeleton rows={4} />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={Sun}
              title={active === "pending" ? "Nothing waiting" : active === "upcoming" ? "No holidays coming up" : "No past holidays"}
              description={active === "pending" ? "New requests show here until they're decided." : "Approved holidays show here."}
            />
          ) : (
            <ul className="divide-y divide-line-soft">
              {shown.map((b) => {
                const d = fromDateString(b.start);
                const mine = b.userId === myId;
                return (
                  <li key={b.key} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:flex-nowrap sm:px-5">
                    <div className="tnum flex w-11 flex-shrink-0 flex-col items-center rounded-[10px] bg-canvas py-1">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-fg-3">{d.toLocaleDateString("en-GB", { month: "short" })}</span>
                      <span className="text-[17px] font-semibold leading-5">{d.getDate()}</span>
                    </div>
                    <div className="min-w-0 flex-[1_1_60%] sm:flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {!mine && b.user && <span className="text-sm font-semibold">{name(b)}</span>}
                        <span className={clsx("tnum text-sm", mine || !b.user ? "font-semibold" : "text-fg-2")}>
                          {formatDayRange(b.start, b.end)}
                          {b.days > 1 && <span className="text-fg-3"> · {b.days} days</span>}
                        </span>
                        <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLES[b.status])}>{STATUS_LABELS[b.status]}</span>
                      </div>
                      {b.reason && <p className="mt-0.5 truncate text-[13px] text-fg-3">{b.reason}</p>}
                    </div>
                    <div className="flex w-full flex-shrink-0 items-center gap-1.5 pl-14 empty:hidden sm:w-auto sm:pl-0">
                      {canDecide(b) && (isManager || (isAssistantManager && b.status === "PENDING")) && (
                        <>
                          {/* Labelled, so it's clear which is which; an approved one can still be declined */}
                          {b.status !== "REJECTED" && b.status !== "CANCELLED" && (
                            <Button variant="secondary" size="sm" aria-label={`Decline ${name(b)}'s holiday`} onClick={() => act(b, "reject")}>
                              <X className="h-4 w-4" /> Decline
                            </Button>
                          )}
                          {b.status !== "APPROVED" && b.status !== "CANCELLED" && (
                            <Button variant="dark" size="sm" aria-label={`Approve ${name(b)}'s holiday`} onClick={() => act(b, "approve")}>
                              <Check className="h-4 w-4" strokeWidth={2.4} /> Approve
                            </Button>
                          )}
                        </>
                      )}
                      {canDecide(b) && isManager && (
                        <Menu
                          label={`More for ${name(b)}'s holiday`}
                          items={[
                            { label: "Edit dates or status", icon: Pencil, onSelect: () => setEditing(b) },
                            { label: "Delete", icon: Trash2, danger: true, onSelect: () => act(b, "delete") },
                          ]}
                        />
                      )}
                      {b.status === "PENDING" && mine && (
                        <Button variant="secondary" size="sm" onClick={() => act(b, "cancel")}>
                          Cancel request
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <MonthOverview bookings={bookings.filter((b) => b.status === "APPROVED" || b.status === "PENDING")} myId={myId} />
      </div>

      <RequestHolidayModal open={showForm} onClose={() => setShowForm(false)} taken={bookings.filter((b) => b.userId === myId && (b.status === "PENDING" || b.status === "APPROVED"))} />

      <EditHolidayModal
        booking={editing}
        onClose={() => setEditing(null)}
        saving={saving}
        onSave={async (b, v) => {
          await saveEdit(b, v);
          setEditing(null);
        }}
      />
    </>
  );
}

// The month at a glance: who's off on each day
export function MonthOverview({ bookings, myId }: { bookings: HolidayBooking[]; myId?: string }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const first = getMonday(month);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const weeksShown = cells[35].getMonth() !== month.getMonth() ? 35 : 42;
  const offOn = useMemo(() => {
    const map = new Map<string, HolidayBooking[]>();
    for (const b of bookings) for (const ds of bookingDates(b)) map.set(ds, [...(map.get(ds) ?? []), b]);
    return map;
  }, [bookings]);
  const navBtn = "flex h-8 w-8 items-center justify-center rounded-lg text-fg-2 hover:bg-line-soft";
  // A day picked to list who's off on it
  const [picked, setPicked] = useState<string | null>(null);
  const pickedOff = picked ? (offOn.get(picked) ?? []) : [];

  return (
    <Card padding={false} className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <button type="button" className={navBtn} aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <h2 className="text-sm font-semibold">Who's off · {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
        <button type="button" className={navBtn} aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="p-3">
        <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-medium text-fg-3">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="tnum grid grid-cols-7 gap-1">
          {cells.slice(0, weeksShown).map((d) => {
            const ds = toDateString(d);
            const off = offOn.get(ds) ?? [];
            const outside = d.getMonth() !== month.getMonth();
            const names = off.map((b) => `${b.user ? `${b.user.firstName} ${b.user.lastName}` : "You"}${b.status === "PENDING" ? " (requested)" : ""}`);
            return (
              <button
                type="button"
                key={ds}
                onClick={() => setPicked(picked === ds ? null : ds)}
                aria-pressed={picked === ds}
                title={names.length ? names.join("\n") : undefined}
                aria-label={`${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${names.length ? `: ${names.join(", ")} off` : ""}`}
                className={clsx(
                  "flex min-h-[52px] flex-col rounded-lg p-1 text-left transition-colors hover:bg-line-soft",
                  outside ? "opacity-40" : "bg-canvas",
                  isSameDay(d, new Date()) && "ring-1 ring-iris",
                  picked === ds && "!bg-iris-soft ring-2 ring-iris",
                )}
              >
                <span className={clsx("text-[11px] font-medium", isSameDay(d, new Date()) ? "text-iris" : "text-fg-3")}>{d.getDate()}</span>
                <div className="mt-auto flex flex-wrap gap-0.5">
                  {off.slice(0, 2).map((b) => (
                    <span
                      key={b.key}
                      className={clsx(
                        "flex h-4 min-w-4 items-center justify-center rounded px-0.5 text-[9px] font-semibold",
                        b.status === "PENDING" ? "border border-dashed border-warn-line bg-warn-soft text-warn-ink" : b.userId === myId ? "bg-ink text-white" : "bg-ok-soft text-ok-ink",
                      )}
                    >
                      {b.user ? `${b.user.firstName[0]}${b.user.lastName[0]}` : "You"}
                    </span>
                  ))}
                  {off.length > 2 && <span className="text-[9px] font-semibold text-fg-3">+{off.length - 2}</span>}
                </div>
              </button>
            );
          })}
        </div>
        {/* The picked day: who's off, each name opening that person */}
        <div className="mt-3 rounded-lg bg-canvas px-3 py-2.5 text-[13px]" aria-live="polite">
          {picked ? (
            <>
              <div className="font-semibold text-fg">{fromDateString(picked).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</div>
              {pickedOff.length ? (
                <ul className="mt-1 space-y-0.5">
                  {pickedOff.map((b) => (
                    <li key={b.key} className="flex items-center gap-2">
                      <span className={clsx("h-2 w-2 flex-shrink-0 rounded-full", b.status === "PENDING" ? "bg-warn-line" : "bg-ok")} />
                      {b.user ? (
                        <PersonLink userId={b.userId} className="font-medium">
                          {b.user.firstName} {b.user.lastName}
                        </PersonLink>
                      ) : (
                        <span className="font-medium">You</span>
                      )}
                      <span className="text-fg-3">
                        {b.status === "PENDING" ? "requested" : "off"}
                        {b.days > 1 ? ` · ${b.days} days` : ""}
                        {b.reason ? ` · ${b.reason}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-0.5 text-fg-3">No one's off</div>
              )}
            </>
          ) : (
            <span className="text-fg-3">Pick a day to see who's off</span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-3">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-ok-soft ring-1 ring-ok/20" />Approved</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-warn-line bg-warn-soft" />Requested</span>
        </div>
      </div>
    </Card>
  );
}

// Pick the first and last day on a calendar, with the days and shifts it covers shown before sending
export function RequestHolidayModal({ open, onClose, taken }: { open: boolean; onClose: () => void; taken: HolidayBooking[] }) {
  const requestMutation = useRequestHoliday();
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const today = toDateString(new Date());
  const horizon = toDateString(addDays(new Date(), 200));
  const { data: myShifts } = useQuery({
    queryKey: ["myShifts", today, horizon],
    queryFn: () => shiftApi.getMyShifts(today, horizon),
    enabled: open,
  });
  const shiftDays = useMemo(() => new Set((myShifts ?? []).map((s) => s.date.slice(0, 10))), [myShifts]);
  const takenDays = useMemo(() => new Set(taken.flatMap(bookingDates)), [taken]);

  const last = end ?? start;
  const days = start && last ? daysInclusive(start, last) : 0;
  const covered = start && last ? bookingDates({ start, end: last }) : [];
  const affected = (myShifts ?? []).filter((s) => covered.includes(s.date.slice(0, 10)));
  const clash = covered.find((d) => takenDays.has(d));
  const error = days > MAX_DAYS ? `Up to ${MAX_DAYS} days in one request. Send another for the rest.` : clash ? `You've already asked for ${formatDayRange(clash, clash)}` : null;

  const close = () => {
    setStart(null);
    setEnd(null);
    setReason("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      dirty={!!start || !!reason.trim()}
      title="Request holiday"
      description="Tap the first day, then the last"
      footer={
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
          <Button
            type="button"
            disabled={!start || !!error}
            loading={requestMutation.isPending}
            onClick={() => start && requestMutation.mutate({ date: start, days, reason: reason || undefined }, { onSuccess: close })}
          >
            {days > 1 ? `Request ${days} days` : "Send request"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex justify-center rounded-xl border border-line p-3">
          <DateRangeCalendar
            start={start}
            end={end}
            min={today}
            onChange={(a, b) => {
              setStart(a);
              setEnd(b);
            }}
            marked={(d) => shiftDays.has(toDateString(d))}
          />
        </div>
        <div className={clsx("tnum rounded-xl px-3.5 py-3 text-[13px]", error ? "bg-bad-soft text-bad" : "bg-canvas text-fg-2")} aria-live="polite">
          {!start ? (
            <span className="text-fg-3">Days with a dot are days you're working.</span>
          ) : error ? (
            error
          ) : (
            <>
              <span className="font-semibold text-fg">
                {formatDayRange(start, last!)} · {days} {days === 1 ? "day" : "days"}
              </span>
              <span className="block">
                {affected.length
                  ? `Covers ${affected.length} of your shifts: ${affected
                      .slice(0, 3)
                      .map((s) => `${fromDateString(s.date.slice(0, 10)).toLocaleDateString("en-GB", { weekday: "short" })} ${s.startTime}–${s.endTime}`)
                      .join(", ")}${affected.length > 3 ? "…" : ""}`
                  : "You're not working on these days."}
              </span>
            </>
          )}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="holidayReason" className="block text-[13px] font-medium text-fg-2">Reason (optional)</label>
          <textarea id="holidayReason" className={clsx(fieldClass, "h-auto border-line-strong py-2.5")} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}

export interface EditValues {
  date: string;
  reason: string;
  status: HolidayStatus;
}

export function EditHolidayModal({ booking, onClose, onSave, saving }: { booking: HolidayBooking | null; onClose: () => void; onSave: (b: HolidayBooking, v: EditValues) => void; saving: boolean }) {
  const [v, setV] = useState<EditValues>({ date: "", reason: "", status: "PENDING" });
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  if (booking && booking.key !== loadedKey) {
    setLoadedKey(booking.key);
    setV({ date: booking.start, reason: booking.reason ?? "", status: booking.status });
  }
  if (!booking && loadedKey) setLoadedKey(null);

  const statuses: { value: HolidayStatus; label: string }[] = [
    { value: "PENDING", label: "Pending" },
    { value: "APPROVED", label: "Approved" },
    { value: "REJECTED", label: "Declined" },
  ];

  const dirty = !!booking && (v.date !== booking.start || v.reason !== (booking.reason ?? "") || v.status !== booking.status);
  return (
    <Modal
      open={!!booking}
      onClose={onClose}
      dirty={dirty}
      title={booking?.user ? `${booking.user.firstName} ${booking.user.lastName}` : "Edit holiday"}
      description={booking ? `${formatDayRange(booking.start, booking.end)}${booking.days > 1 ? ` · ${booking.days} days` : ""}` : undefined}
      footer={
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="button" loading={saving} onClick={() => booking && onSave(booking, v)}>Save changes</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1.5 text-[13px] font-medium text-fg-2">Status</div>
          <Segmented label="Status" className="flex w-full" value={v.status === "CANCELLED" ? "PENDING" : v.status} onChange={(status) => setV({ ...v, status })} options={statuses} />
        </div>
        {booking?.days === 1 ? (
          <DateField label="Day" value={v.date} onChange={(date) => setV({ ...v, date })} />
        ) : (
          <p className="rounded-xl bg-canvas px-3.5 py-2.5 text-[13px] text-fg-2">
            To change the days, delete this booking and ask for a new one. Status and reason apply to all {booking?.days} days.
          </p>
        )}
        <div className="space-y-1.5">
          <label htmlFor="editReason" className="block text-[13px] font-medium text-fg-2">Reason</label>
          <textarea id="editReason" className={clsx(fieldClass, "h-auto min-h-[70px] resize-y border-line-strong py-2.5")} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />
        </div>
      </div>
    </Modal>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function HolidaysPage() {
  return useIsDesktop() ? <HolidaysPageDesktop /> : <PhoneHolidays />;
}
