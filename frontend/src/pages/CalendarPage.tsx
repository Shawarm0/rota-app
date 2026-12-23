import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ChevronsUpDown, Plus } from "lucide-react";
import clsx from "clsx";
import { compactFieldClass } from "../components/ui/styles";
import { TopBar } from "../components/layout/TopBar";
import { Modal } from "../components/ui/Modal";
import { Button } from "../components/ui/Button";
import { GridSkeleton } from "../components/ui/Skeleton";
import { Segmented } from "../components/ui/Segmented";
import { MonthView } from "../components/calendar/MonthView";
import { WeekView } from "../components/calendar/WeekView";
import { DayView } from "../components/calendar/DayView";
import {
  DEFAULT_CAT_COLOR,
  categoryOf,
  daysBetween,
  peopleCount,
  shiftStore,
  shiftsOn,
  statusNote,
  tint,
  tintSolid,
  visibleRange,
  type CalendarView,
} from "../components/calendar/calendarUtils";
import { useApprovedHolidays } from "../hooks/useHolidays";
import { useUpdateShift, useDeleteShift } from "../hooks/useRotas";
import { useLocations } from "../hooks/useLocations";
import { useCategories } from "../hooks/useCategories";
import { usePermissions } from "../hooks/usePermissions";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { useOverlays } from "../lib/overlays";
import * as shiftApi from "../api/shift.api";
import * as userApi from "../api/user.api";
import { addDays, formatRange, fromDateString, getMonday, isSameDay, toDateString } from "../lib/dateUtils";
import type { HolidayRequest, Shift } from "../types";
import { useAuthStore } from "../stores/authStore";
import { STAFF_ROLES } from "../types";
import { ShiftSheet } from "../components/shifts/ShiftSheet";
import { StorePicker } from "../components/layout/StorePicker";
import { useStoreView } from "../hooks/useStoreView";
import { confirmAction } from "../lib/confirm";
import { term } from "../lib/terms";
import { PhoneSchedule } from "../phone/Schedule";

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];

// Employees never see categories, so their own shifts use the default colour
const OWN_SHIFT_COLOR = DEFAULT_CAT_COLOR;

function CalendarPageDesktop() {
  // Always opens on the week; a link (search, Home) can open a day or month just for that visit
  const [view, setView] = useState<CalendarView>("week");
  const [cursor, setCursor] = useState(() => new Date());
  // A person's split day on phones: which of their shifts to edit
  const [pickShifts, setPickShifts] = useState<Shift[] | null>(null);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  // Assistant managers who work at two stores without seeing others pick here; everyone else uses the sidebar's store
  const [assistantStore, setLocationFilter] = useState<string>("");
  const openAddShift = useOverlays((o) => o.openAddShift);
  const isDesktop = useIsDesktop();

  // Managers and assistant managers see the whole team and can edit shifts
  const { canManageStaff: isManager, canEditStore, storeOptions, calendarStores, homeStore, canSeeCategoryNames, isOwner } = usePermissions();
  const userId = useAuthStore((s) => s.user?.id);
  // Assistant managers who also work at another store switch between stores, never both at once
  const oneStoreAtATime = !!calendarStores && calendarStores.length > 1;
  const { store: sharedStore, multi: sharedPicker, inScope, inScopeName } = useStoreView("calendar");
  // By store name; "" is every store (or, for those assistant managers, their home store)
  const locationFilter = sharedPicker
    ? oneStoreAtATime
      ? sharedStore && sharedStore.id !== homeStore?.id && calendarStores.some((c) => c.id === sharedStore.id)
        ? sharedStore.name
        : ""
      : (sharedStore?.name ?? "")
    : assistantStore;
  const viewingOtherStore = oneStoreAtATime && !!locationFilter && locationFilter !== homeStore?.name;

  // The view used to be remembered between visits; forget any old choice
  useEffect(() => {
    try {
      localStorage.removeItem("calendarView");
    } catch {
      // Storage unavailable; nothing to forget
    }
  }, []);

  // Links from search and the home screen: /calendar?view=day&date=2026-12-14
  // ...&edit=<shift id> (search's ⌘/Ctrl+↵) also opens that shift's edit panel once it's loaded
  const [params, setParams] = useSearchParams();
  const [editAfterLoad, setEditAfterLoad] = useState<string | null>(null);
  useEffect(() => {
    const d = params.get("date");
    const v = params.get("view");
    const e = params.get("edit");
    if (!d && !v && !e) return;
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) setCursor(fromDateString(d));
    if (v === "day" || v === "week" || v === "month") setView(v);
    if (e) setEditAfterLoad(e);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const range = visibleRange(view, cursor);
  const from = toDateString(range.start);
  const to = toDateString(range.end);
  const days = daysBetween(range.start, range.end);

  const { data: myShifts, isLoading: myLoading } = useQuery({
    queryKey: ["myShifts", from, to],
    queryFn: () => shiftApi.getMyShifts(from, to),
    enabled: !isManager,
  });
  const { data: allShifts, isLoading: allLoading } = useQuery({
    queryKey: ["allShifts", from, to, locationFilter],
    queryFn: () => shiftApi.getAllShifts(from, to, locationFilter || undefined),
    enabled: isManager,
  });
  const { data: holidayData } = useApprovedHolidays(from, to);
  const { data: employees } = useQuery({
    queryKey: ["users", "EMPLOYEE"],
    queryFn: () => userApi.listUsers(STAFF_ROLES),
    enabled: isManager,
  });
  const { data: locations } = useLocations();
  const { data: categories } = useCategories(canSeeCategoryNames);
  const multiStore = (locations?.length ?? 0) > 1;
  const updateShift = useUpdateShift();
  const deleteShift = useDeleteShift();

  // On "all stores" with some open in other tabs, only the remaining stores' shifts and people's holidays
  const homeOf = new Map((employees ?? []).map((e) => [e.id, e.locationId]));
  // (with one store left, as much as with several: the server only filters for a store picked on this screen)
  const shifts: Shift[] = ((isManager ? allShifts : myShifts) ?? []).filter((s) => !isManager || inScopeName(shiftStore(s)));
  const isLoading = isManager ? allLoading : myLoading;
  // The holiday list covers their home store's team, so on another store's calendar show only their own
  const holidays: HolidayRequest[] = (holidayData ?? []).filter(
    (h) => (!viewingOtherStore || h.userId === userId) && (!isManager || h.userId === userId || inScope(homeOf.get(h.userId))),
  );

  const colorOf = (s: Shift) => (isManager ? categoryOf(s)?.color || DEFAULT_CAT_COLOR : OWN_SHIFT_COLOR);
  const canEdit = (s: Shift) => isManager && canEditStore(shiftStore(s));
  // Store names on shifts are only worth showing when more than one store is on screen
  const showStore = isManager && multiStore && !locationFilter;

  const today = new Date();
  const move = (step: number) => {
    if (view === "month") {
      const target = new Date(cursor.getFullYear(), cursor.getMonth() + step, 1);
      setCursor(target.getMonth() === today.getMonth() && target.getFullYear() === today.getFullYear() ? today : target);
    } else {
      // The day view's strip already picks the day, so its arrows step a week like the week view
      setCursor(addDays(cursor, step * 7));
    }
  };
  const stepLabel = view === "month" ? "month" : "week";

  // Today is disabled once it's already on screen, so the button never appears to do nothing
  const sameMonth = cursor.getMonth() === today.getMonth() && cursor.getFullYear() === today.getFullYear();
  const todayInView =
    view === "day"
      ? isSameDay(cursor, today)
      : view === "week"
        ? isSameDay(getMonday(cursor), getMonday(today))
        : sameMonth && (isDesktop || isSameDay(cursor, today));

  const title =
    view === "month"
      ? cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
      : view === "week"
        ? formatRange(range.start, range.end)
        : cursor.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const openDay = (day: Date) => {
    setCursor(day);
    setView("day");
  };

  const handleEditShift = (shift: Shift) => {
    if (!canEdit(shift)) return;
    setPickShifts(null);
    setEditingShift(shift);
  };
  useEffect(() => {
    if (!editAfterLoad) return;
    const s = shifts.find((x) => x.id === editAfterLoad);
    if (!s) return;
    setEditAfterLoad(null);
    handleEditShift(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editAfterLoad, shifts]);

  const locationOptions = oneStoreAtATime
    ? calendarStores.map((l) => ({ value: l.name === homeStore?.name ? "" : l.name, label: l.name }))
    : [{ value: "", label: `All ${term.stores}` }, ...(locations?.map((l) => ({ value: l.name, label: l.name })) || [])];

  const navButton = "flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong bg-white text-fg-2 transition-colors hover:bg-canvas";
  const viewProps = { shifts, holidays, colorOf, canEdit, onEdit: handleEditShift, showStore };
  const weekDays = daysBetween(getMonday(cursor), addDays(getMonday(cursor), 6));

  return (
    <>
      <TopBar
        title="Calendar"
        subtitle="Rotas and holidays at a glance"
        actions={
          isManager && (
            // In day view it starts on the day being looked at
            <Button onClick={() => openAddShift(view === "day" ? { date: toDateString(cursor) } : {})}>
              <Plus className="h-4 w-4" /> Additional shift
            </Button>
          )
        }
      />
      <div className="max-w-[1400px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        <div className="overflow-hidden rounded-card border border-line bg-white shadow-card">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-b border-line px-4 py-3 sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <button onClick={() => move(-1)} aria-label={`Previous ${stepLabel}`} title={`Previous ${stepLabel}`} className={navButton}>
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button onClick={() => move(1)} aria-label={`Next ${stepLabel}`} title={`Next ${stepLabel}`} className={navButton}>
                <ChevronRight className="h-4 w-4" />
              </button>
              <h2 className="tnum ml-2 truncate text-[17px] font-semibold tracking-[-0.01em]" aria-live="polite">
                {title}
              </h2>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Button
                variant="secondary"
                size="sm"
                className="h-9"
                disabled={todayInView}
                title={todayInView ? "You're looking at today" : "Go to today"}
                onClick={() => setCursor(new Date())}
              >
                Today
              </Button>
              <Segmented label="Calendar view" value={view} onChange={setView} options={VIEWS} className="flex-1 sm:flex-none" />
              {isManager && sharedPicker && <StorePicker screen="calendar" className="w-full sm:w-auto" />}
              {isManager && !sharedPicker && oneStoreAtATime && (
                <div className="relative w-full sm:w-auto">
                  <select
                    aria-label={term.Store}
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                    className={clsx(compactFieldClass, "w-full cursor-pointer appearance-none pr-8 font-medium sm:w-auto")}
                  >
                    {locationOptions.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                  <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
                </div>
              )}
            </div>
          </div>

          {/* The day view's week, for hopping between days */}
          {view === "day" && (
            <div className="tnum grid grid-cols-7 gap-1 border-b border-line-soft px-2 py-2 sm:px-4">
              {weekDays.map((d) => {
                const selected = isSameDay(d, cursor);
                const count = isManager ? peopleCount(shiftsOn(shifts, d)) : shiftsOn(shifts, d).length;
                return (
                  <button
                    key={toDateString(d)}
                    type="button"
                    onClick={() => setCursor(d)}
                    aria-pressed={selected}
                    aria-label={d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
                    className={clsx(
                      "flex flex-col items-center rounded-xl py-1.5 transition-colors sm:flex-row sm:justify-center sm:gap-2 sm:py-2",
                      selected ? "bg-ink text-white" : "text-fg hover:bg-line-soft",
                    )}
                  >
                    <span className={clsx("text-[11px] font-medium sm:text-xs", selected ? "text-white/75" : isSameDay(d, today) ? "text-iris" : "text-fg-3")}>
                      {d.toLocaleDateString("en-GB", { weekday: "short" })}
                    </span>
                    <span className="text-base font-semibold leading-5">{d.getDate()}</span>
                    <span className={clsx("text-[11px]", selected ? "text-white/75" : "text-fg-3")}>
                      {count ? (isManager ? `${count} on` : `${count}`) : "–"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {isLoading ? (
            <GridSkeleton rows={view === "month" ? 5 : 3} cols={7} />
          ) : view === "month" ? (
            <MonthView
              {...viewProps}
              days={days}
              month={cursor.getMonth()}
              selected={cursor}
              isManager={isManager}
              onPick={setPickShifts}
              onOpenDay={openDay}
              onSelectDay={setCursor}
              today={today}
            />
          ) : view === "week" ? (
            <WeekView {...viewProps} days={days} isManager={isManager} onOpenDay={openDay} today={today} />
          ) : (
            <DayView
              {...viewProps}
              day={cursor}
              shifts={shiftsOn(shifts, cursor)}
              holidays={holidays.filter((h) => isSameDay(h.date, cursor))}
              onPick={setPickShifts}
              now={today}
            />
          )}

          {/* Legend: colour is the category; the shape says the status */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3.5 text-[13px] text-fg-2 sm:px-5">
            {isManager &&
              (canSeeCategoryNames && categories?.length ? (
                <>
                  {/* Only the stores in view's categories (one store, or those not open in other tabs) */}
                  {categories.filter((c) => inScope(c.locationId)).map((c) => (
                    <span key={c.id} className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                      {isOwner && multiStore && c.location ? `${c.name} · ${c.location.name}` : c.name}
                    </span>
                  ))}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: DEFAULT_CAT_COLOR }} />
                    No category
                  </span>
                </>
              ) : null)}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded border" style={{ backgroundColor: tintSolid(DEFAULT_CAT_COLOR, 0.16), borderColor: tint(DEFAULT_CAT_COLOR, 0.32) }} />
              Assigned
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded border-[1.5px] bg-white" style={{ borderColor: DEFAULT_CAT_COLOR }} />
              Additional
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="hatch-open h-3 w-5 rounded border border-line" />
              Open
            </span>
            {isManager && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-5 rounded border border-dashed border-warn-line bg-warn-soft" />
                Awaiting approval
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded bg-bad-soft px-1 text-[11px] font-medium text-bad">Off</span>
              Holiday
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded bg-warn-soft px-1 text-[11px] font-medium text-warn-ink">Requested</span>
              Holiday request
            </span>
          </div>
        </div>
      </div>

      {/* A split day on phones: choose the shift */}
      <Modal
        open={!!pickShifts}
        onClose={() => setPickShifts(null)}
        title={pickShifts?.[0]?.user ? `${pickShifts[0].user.firstName} ${pickShifts[0].user.lastName}` : "Shifts"}
        description={pickShifts ? `${pickShifts.length} shifts · choose one to edit` : undefined}
      >
        <div className="flex flex-col gap-2">
          {pickShifts?.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handleEditShift(s)}
              disabled={!canEdit(s)}
              className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3 text-left transition-colors hover:bg-gray-50 disabled:cursor-default"
            >
              <span>
                <span className="tnum block text-[15px] font-semibold">{s.startTime} – {s.endTime}</span>
                <span className="block text-[13px] text-fg-3">
                  {[shiftStore(s), statusNote(s), s.notes].filter(Boolean).join(" · ") || "Assigned"}
                </span>
              </span>
              {canEdit(s) && <ChevronRight className="h-4 w-4 flex-shrink-0 text-fg-3" />}
            </button>
          ))}
        </div>
      </Modal>

      {/* Edit shift */}
      {isManager && (
        <ShiftSheet
          open={!!editingShift}
          onClose={() => setEditingShift(null)}
          title="Edit shift"
          statusChoice
          pickDate
          // Keep the current person choosable even if they're outside the visible staff list
          people={[
            ...(employees ?? []),
            ...(editingShift?.user && !employees?.some((e) => e.id === editingShift.userId) ? [editingShift.user] : []),
          ]}
          stores={storeOptions(locations)}
          selfKey={editingShift?.id}
          initial={
            editingShift
              ? {
                  date: editingShift.date.slice(0, 10),
                  startTime: editingShift.startTime,
                  endTime: editingShift.endTime,
                  userId: editingShift.userId || "",
                  location: editingShift.location || "",
                  notes: editingShift.notes || "",
                  status: editingShift.status,
                }
              : {}
          }
          submitting={updateShift.isPending}
          onSubmit={(v) =>
            updateShift.mutate(
              {
                id: editingShift!.id,
                data: { date: v.date || undefined, startTime: v.startTime, endTime: v.endTime, userId: v.userId || null, location: v.location, notes: v.notes, status: v.status },
              },
              { onSuccess: () => setEditingShift(null) },
            )
          }
          onDelete={async () => {
            const s = editingShift!;
            const who = s.user ? `${s.user.firstName}'s` : "This open";
            const ok = await confirmAction({
              title: "Delete this shift?",
              body: `${who} ${s.startTime}–${s.endTime} shift on ${new Date(s.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} will be removed from the rota.`,
              confirmLabel: "Delete shift",
            });
            if (!ok) return;
            deleteShift.mutate(s.id);
            setEditingShift(null);
          }}
        />
      )}

    </>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function CalendarPage() {
  const isDesktop = useIsDesktop();
  const { canManageStaff } = usePermissions();
  return isDesktop ? <CalendarPageDesktop /> : <PhoneSchedule initialMode={canManageStaff ? "everyone" : "mine"} />;
}
