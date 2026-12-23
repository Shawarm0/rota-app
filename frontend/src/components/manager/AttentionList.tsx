import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeftRight, Check, Inbox, Sun, X } from "lucide-react";
import clsx from "clsx";
import { useShiftsToCover } from "../../hooks/useDashboard";
import { useCrossStoreRequests, useDecideCrossStoreRequest } from "../../hooks/useShifts";
import { useApprovedHolidays, useHolidayBookingAction, useHolidayRequests } from "../../hooks/useHolidays";
import * as shiftApi from "../../api/shift.api";
import { groupHolidays, bookingDates } from "../../lib/holidayGroups";
import { askDeclineReason } from "../../lib/declineHoliday";
import { formatDayRange, fromDateString } from "../../lib/dateUtils";
import { Button } from "../ui/Button";
import { useStoreView } from "../../hooks/useStoreView";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { STAFF_ROLES } from "../../types";
import { EmptyState } from "../ui/EmptyState";
import { ListSkeleton } from "../ui/Skeleton";
import { useTabStores } from "../../hooks/useTabStores";
import type { Shift } from "../../types";
import { term } from "../../lib/terms";

type Kind = "cover" | "holiday" | "store";

export interface AttentionItem {
  id: string;
  kind: Kind;
  date: string;
  title: string;
  meta: string;
  // What deciding it changes, e.g. "Their 09:00–17:00 shift becomes open"
  impact?: string;
  impactTone?: "warn" | "muted";
  // The store it belongs to, for the sidebar's store filter (null when unknown)
  storeId?: string | null;
  details?: string[];
  // For the phone's request page: whose it is, which shift, and who else is off then
  userId?: string;
  shiftId?: string;
  othersOff?: string[];
  onApprove?: () => void;
  onDecline?: () => void;
  // Asks why first, then declines; resolves to whether it was. onDecline declines straight away (several at once).
  askDecline?: () => Promise<boolean>;
}

export function shortDate(date: string) {
  const d = fromDateString(date.slice(0, 10));
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export const kindStyle: Record<Kind, { icon: typeof Sun; tile: string; tag: string; label: string }> = {
  cover: { icon: AlertCircle, tile: "bg-warn-soft text-warn", tag: "bg-warn-soft text-warn", label: "Cover needed" },
  holiday: { icon: Sun, tile: "bg-iris-soft text-iris", tag: "bg-iris-soft text-iris-ink", label: "Holiday" },
  store: { icon: ArrowLeftRight, tile: "bg-line-soft text-fg-2", tag: "bg-line-soft text-fg-2", label: `Other ${term.store}` },
};

const tabs: { id: "all" | Kind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "cover", label: "Cover" },
  { id: "holiday", label: "Holidays" },
  { id: "store", label: `Other ${term.stores}` },
];

interface AttentionListProps {
  // Show only the first few, with a link to the full list
  limit?: number;
  // Tick several and approve or decline them together
  selectable?: boolean;
  // Wide screens show the chosen item's details beside the list
  selectedId?: string | null;
  onSelect?: (item: AttentionItem) => void;
  // Which screen's store button it follows
  screen?: string;
  // How many of each kind are waiting in the stores in view, e.g. for the home screen's tile
  onCounts?: (counts: { all: number; cover: number; holiday: number; store: number }) => void;
  // The items as listed (after the tab), e.g. so Requests can move on to the next one
  onShown?: (items: AttentionItem[]) => void;
}

// What's waiting on a manager at the stores in view, newest first: shared by this list and the phone's
// Requests inbox (src/phone/Requests)
export function useAttentionItems(screen = "requests") {
  const { data: toCover, isLoading: coverLoading } = useShiftsToCover();
  const { data: crossStore } = useCrossStoreRequests(true);
  const { data: holidays, isLoading: holidaysLoading } = useHolidayRequests("PENDING");
  const decide = useDecideCrossStoreRequest();
  const { inScope } = useStoreView(screen);
  const { allowsId } = useTabStores();
  const { data: staff } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const homeOf = (userId: string) => staff?.find((u) => u.id === userId)?.locationId ?? null;
  const storeIdOf = (name: string | null | undefined) => (name ? (locations?.find((l) => l.name === name)?.id ?? null) : null);
  const bookingAction = useHolidayBookingAction();

  const bookings = useMemo(() => groupHolidays((holidays ?? []).filter((h) => h.canDecide !== false)), [holidays]);
  // The span of pending holidays, to see whose shifts they'd open up and who else is off
  const from = bookings.length ? bookings.map((b) => b.start).sort()[0] : undefined;
  const to = bookings.length ? bookings.map((b) => b.end).sort().slice(-1)[0] : undefined;
  const { data: rangeShifts } = useQuery({
    queryKey: ["allShifts", from, to, ""],
    queryFn: () => shiftApi.getAllShifts(from!, to!),
    enabled: !!from,
  });
  const { data: approvedOff } = useApprovedHolidays(from, to, !!from);

  const items = useMemo((): AttentionItem[] => {
    const list: AttentionItem[] = [];
    for (const s of toCover ?? []) {
      const store = s.location ?? s.rota.location?.name;
      list.push({
        id: `cover-${s.id}`,
        kind: "cover",
        date: s.date,
        storeId: storeIdOf(store),
        shiftId: s.id,
        title: store ? `Open shift at ${store}` : "Open shift needs cover",
        meta: `${shortDate(s.date)} · ${s.startTime}–${s.endTime}`,
      });
    }
    for (const r of crossStore ?? []) {
      list.push({
        id: `store-${r.id}`,
        kind: "store",
        userId: r.user.id,
        storeId: r.user.locationId ?? homeOf(r.user.id),
        date: r.date,
        title: `${r.user.firstName} ${r.user.lastName}${r.store ? ` to ${r.store}` : ""}`,
        meta: `${shortDate(r.date)} · ${r.startTime}–${r.endTime}${r.requestedBy ? ` · asked by ${r.requestedBy}` : ""}${r.draft ? " · draft rota" : ""}`,
        impact: `Approving adds ${r.startTime}–${r.endTime} at ${r.store ?? `the other ${term.store}`} to their week`,
        impactTone: "muted",
        onApprove: () => decide.mutate({ id: r.id, approve: true }),
        onDecline: () => decide.mutate({ id: r.id, approve: false }),
      });
    }
    for (const b of bookings) {
      const dates = bookingDates(b);
      const theirs: Shift[] = (rangeShifts ?? []).filter((s) => s.userId === b.userId && dates.includes(s.date.slice(0, 10)));
      const offList = (approvedOff ?? []).filter((h) => h.userId !== b.userId && h.status === "APPROVED" && dates.includes(h.date.slice(0, 10)));
      const othersOff = new Set(offList.map((h) => h.userId));
      const offNames = [...new Map(offList.map((h) => [h.userId, h.user ? `${h.user.firstName} ${h.user.lastName}` : "Someone"])).values()];
      const first = b.user?.firstName ?? "Their";
      const shiftLabel = (s: Shift) => `${fromDateString(s.date.slice(0, 10)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })} ${s.startTime}–${s.endTime}`;
      const impact = !rangeShifts
        ? undefined
        : theirs.length === 0
          ? "No published shifts affected"
          : theirs.length === 1
            ? `${first}'s ${theirs[0].startTime}–${theirs[0].endTime} becomes an open shift`
            : `${theirs.length} of ${first}'s shifts become open`;
      list.push({
        id: `holiday-${b.key}`,
        kind: "holiday",
        storeId: homeOf(b.userId),
        date: b.start,
        title: `${b.user?.firstName ?? ""} ${b.user?.lastName ?? ""}`.trim() || "Holiday request",
        meta: `${b.days > 1 ? `${formatDayRange(b.start, b.end)} · ${b.days} days` : shortDate(b.start)}${b.reason ? ` · ${b.reason}` : ""}`,
        impact: impact && (othersOff.size ? `${impact} · ${othersOff.size} other${othersOff.size > 1 ? "s" : ""} off` : impact),
        impactTone: theirs.length || othersOff.size ? "warn" : "muted",
        details: theirs.map(shiftLabel),
        userId: b.userId,
        othersOff: offNames,
        onApprove: () => bookingAction.mutate({ ids: b.ids, action: "decide-approve" }),
        onDecline: () => bookingAction.mutate({ ids: b.ids, action: "decide-reject" }),
        askDecline: async () => {
          const reason = await askDeclineReason(b.user?.firstName ?? "this", formatDayRange(b.start, b.end));
          if (reason === null) return false;
          bookingAction.mutate({ ids: b.ids, action: "decide-reject", reason: reason || undefined });
          return true;
        },
      });
    }
    // Only the sidebar's store; anything we can't place stays visible. A store open in its own tab
    // is decided there, so other tabs don't approve or decline for it.
    return list
      .filter((i) => inScope(i.storeId))
      .map((i) => (allowsId(i.storeId) ? i : { ...i, onApprove: undefined, onDecline: undefined, askDecline: undefined }))
      .sort((a, b) => a.date.slice(0, 10).localeCompare(b.date.slice(0, 10)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toCover, crossStore, bookings, rangeShifts, approvedOff, inScope, allowsId, staff, locations]);

  return { items, loading: coverLoading || holidaysLoading };
}

// Everything waiting on a manager in one list: shifts needing cover, holiday requests and staff asked to
// work at another store. Approve and decline happen in place, one at a time or together.
export function AttentionList({ limit, selectable, selectedId, onSelect, screen = "requests", onCounts, onShown }: AttentionListProps) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"all" | Kind>("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const { items, loading } = useAttentionItems(screen);

  const counts = {
    all: items.length,
    cover: items.filter((i) => i.kind === "cover").length,
    holiday: items.filter((i) => i.kind === "holiday").length,
    store: items.filter((i) => i.kind === "store").length,
  };
  useEffect(() => {
    onCounts?.(counts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts.all, counts.cover, counts.holiday, counts.store]);
  const filtered = tab === "all" ? items : items.filter((i) => i.kind === tab);
  const shown = limit ? filtered.slice(0, limit) : filtered;
  const shownKey = shown.map((i) => i.id).join(",");
  useEffect(() => {
    onShown?.(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);
  const decidable = shown.filter((i) => i.onApprove);
  const chosen = decidable.filter((i) => picked.has(i.id));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const runAll = (approve: boolean) => {
    for (const i of chosen) (approve ? i.onApprove : i.onDecline)?.();
    setPicked(new Set());
  };

  return (
    <div>
      <div role="tablist" className="flex gap-4 overflow-x-auto border-b border-line px-4 text-[13px] font-medium sm:px-5">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={clsx(
              "-mb-px whitespace-nowrap border-b-2 py-2 transition-colors",
              tab === t.id ? "border-fg text-fg" : "border-transparent text-fg-3 hover:text-fg",
            )}
          >
            {t.label} <span className="tnum text-fg-3">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {selectable && decidable.length > 1 && (
        <div className="flex min-h-[48px] flex-wrap items-center gap-3 border-b border-line-soft bg-canvas/60 px-4 py-2 sm:px-5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-fg-2">
            <input
              type="checkbox"
              className="h-4 w-4 accent-iris"
              checked={chosen.length === decidable.length}
              ref={(el) => {
                if (el) el.indeterminate = chosen.length > 0 && chosen.length < decidable.length;
              }}
              onChange={(e) => setPicked(e.target.checked ? new Set(decidable.map((i) => i.id)) : new Set())}
            />
            {chosen.length ? `${chosen.length} selected` : "Select all"}
          </label>
          {chosen.length > 0 && (
            <div className="ml-auto flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => runAll(false)}>
                Decline {chosen.length}
              </Button>
              <Button variant="dark" size="sm" onClick={() => runAll(true)}>
                <Check className="h-4 w-4" strokeWidth={2.4} /> Approve {chosen.length}
              </Button>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <ListSkeleton rows={limit ?? 4} />
      ) : shown.length === 0 ? (
        <EmptyState icon={Inbox} title="All caught up" description="Nothing is waiting for you right now." />
      ) : (
        <ul>
          {shown.map((item) => {
            const style = kindStyle[item.kind];
            const Icon = style.icon;
            const isSelected = selectedId === item.id;
            return (
              <li
                key={item.id}
                className={clsx(
                  "flex flex-col gap-3 border-b border-line-soft px-4 py-3.5 last:border-b-0 sm:flex-row sm:items-center sm:px-5",
                  isSelected && "bg-iris-soft/50",
                  onSelect && "cursor-pointer hover:bg-canvas/60",
                )}
                onClick={onSelect ? () => onSelect(item) : undefined}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {selectable && item.onApprove && decidable.length > 1 && (
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.title}`}
                      className="mt-2 h-4 w-4 flex-shrink-0 accent-iris"
                      checked={picked.has(item.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggle(item.id)}
                    />
                  )}
                  <span className={clsx("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[9px]", style.tile)}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">
                      {item.title}
                      <span className={clsx("ml-2 rounded-md px-1.5 py-px align-middle text-[11px] font-semibold sm:hidden", style.tag)}>{style.label}</span>
                    </p>
                    <p className="tnum truncate text-[13px] text-fg-3">{item.meta}</p>
                    {item.impact && (
                      <p className={clsx("tnum mt-0.5 text-[12.5px]", item.impactTone === "warn" ? "text-warn-ink" : "text-fg-3")}>{item.impact}</p>
                    )}
                  </div>
                </div>
                {item.kind === "cover" ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full sm:w-auto"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate("/manager/shifts-to-cover");
                    }}
                  >
                    Find cover
                  </Button>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {/* Labelled on the Requests screen; icons (with tooltips) in Home's narrow panel */}
                    <Button variant="secondary" size="sm" onClick={item.askDecline ?? item.onDecline} aria-label={`Decline ${item.title}`} title="Decline" className={selectable ? undefined : "sm:w-8 sm:px-0"}>
                      <X className="hidden h-4 w-4 sm:block" />
                      <span className={selectable ? undefined : "sm:hidden"}>Decline</span>
                    </Button>
                    <Button variant="dark" size="sm" onClick={item.onApprove} aria-label={`Approve ${item.title}`} title="Approve" className={selectable ? undefined : "sm:w-8 sm:px-0"}>
                      <Check className="hidden h-4 w-4 sm:block" strokeWidth={2.4} />
                      <span className={selectable ? undefined : "sm:hidden"}>Approve</span>
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {limit && filtered.length > limit && (
        <Link to="/requests" className="block border-t border-line-soft py-3 text-center text-[13px] font-medium text-iris hover:text-iris-hover">
          View all {filtered.length}
        </Link>
      )}
    </div>
  );
}
