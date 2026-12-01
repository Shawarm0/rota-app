import { useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { ChevronLeft, ChevronRight, ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import { compactFieldClass } from "../components/ui/styles";
import { TopBar } from "../components/layout/TopBar";
import { Modal } from "../components/ui/Modal";
import { Input } from "../components/ui/Input";
import { Select } from "../components/ui/Select";
import { Button } from "../components/ui/Button";
import { Spinner } from "../components/ui/Spinner";
import { useQuery } from "@tanstack/react-query";
import { useApprovedHolidays } from "../hooks/useHolidays";
import { useUpdateShift, useDeleteShift } from "../hooks/useRotas";
import { useLocations } from "../hooks/useLocations";
import { useCategories } from "../hooks/useCategories";
import { usePermissions } from "../hooks/usePermissions";
import { AdditionalShiftModal } from "../components/shifts/AdditionalShiftModal";
import * as shiftApi from "../api/shift.api";
import * as userApi from "../api/user.api";
import { isSameDay, toDateString } from "../lib/dateUtils";
import type { Shift, ShiftStatus } from "../types";
import clsx from "clsx";
import { useAuthStore } from "../stores/authStore";
import { STAFF_ROLES } from "../types";
import { ShiftTemplatePicker } from "../components/shifts/ShiftTemplatePicker";
import { applyShiftTemplate } from "../lib/shiftTemplates";

const ALL_STATUSES: { value: ShiftStatus; label: string }[] = [
  { value: "ASSIGNED", label: "Assigned" },
  { value: "ADDITIONAL", label: "Additional" },
  { value: "AVAILABLE", label: "Available" },
];

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAYS_SHORT = ["M", "T", "W", "T", "F", "S", "S"];
// Staff without a category the viewer can see (including other stores' staff) show in the default blue
const DEFAULT_CAT_COLOR = "#5B5BD6";
// Employees never see categories, so their own shifts use the default colour too
const OWN_SHIFT_COLOR = DEFAULT_CAT_COLOR;

function getInitials(s: Shift): string {
  if (!s.user) return "—";
  return `${s.user.firstName[0]}${s.user.lastName[0]}`;
}

function getCatColor(s: Shift): string {
  return (s.user as any)?.category?.color || DEFAULT_CAT_COLOR;
}

const STATUS_ORDER: Record<string, number> = { AVAILABLE: 0, ASSIGNED: 1, ADDITIONAL: 2 };

function sortShifts(shifts: Shift[]): Shift[] {
  return [...shifts].sort((a, b) => {
    const aCat = (a.user as any)?.category?.name || "";
    const bCat = (b.user as any)?.category?.name || "";
    const aOpen = a.status === "AVAILABLE" || !aCat;
    const bOpen = b.status === "AVAILABLE" || !bCat;
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    if (aCat !== bCat) return aCat.localeCompare(bCat);
    const aStatus = STATUS_ORDER[a.status] ?? 1;
    const bStatus = STATUS_ORDER[b.status] ?? 1;
    if (aStatus !== bStatus) return aStatus - bStatus;
    const aName = a.user ? `${a.user.firstName} ${a.user.lastName}` : "";
    const bName = b.user ? `${b.user.firstName} ${b.user.lastName}` : "";
    return aName.localeCompare(bName);
  });
}

// One entry per person, so someone working a split day shows once. Open shifts stay separate.
function groupByPerson(shifts: Shift[]): Shift[][] {
  const groups = new Map<string, Shift[]>();
  for (const s of shifts) {
    const key = s.userId && s.status !== "AVAILABLE" ? s.userId : `shift:${s.id}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()].map((g) => [...g].sort((a, b) => a.startTime.localeCompare(b.startTime)));
}

// Earliest first for the day view; a split day sits where its first shift starts
function byStartTime(groups: Shift[][]): Shift[][] {
  return [...groups].sort(
    (a, b) => a[0].startTime.localeCompare(b[0].startTime) || a[0].endTime.localeCompare(b[0].endTime),
  );
}

const shiftStore = (s: Shift) => s.location ?? s.rota?.location?.name ?? "";

// The day's shifts under a heading per store, alphabetically, with shifts that have no store last
function groupByStore(shifts: Shift[]): { store: string; shifts: Shift[] }[] {
  const stores = [...new Set(shifts.map(shiftStore))].sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b)));
  return stores.map((store) => ({ store, shifts: shifts.filter((s) => shiftStore(s) === store) }));
}

// Employees only see their own shifts, so show when the shift is rather than their own initials
function ShiftPill({ shift, label, color }: { shift: Shift; label?: string; color?: string }) {
  const catColor = color ?? getCatColor(shift);

  if (shift.status === "AVAILABLE") {
    return (
      <span className="hatch-open inline-flex items-center rounded-md border border-line px-1 py-0 text-[10px] font-semibold leading-[18px] text-fg-2">
        Open
      </span>
    );
  }

  // Someone from another store, waiting for their home store manager to approve
  if (shift.crossStoreStatus === "PENDING") {
    return (
      <span
        title="Awaiting approval from their home store"
        className="inline-flex items-center rounded-md border border-dashed border-warn-line bg-warn-soft px-1 py-0 text-[10px] font-semibold leading-[18px] text-warn-ink"
      >
        {label ?? getInitials(shift)}?
      </span>
    );
  }

  if (shift.status === "ADDITIONAL") {
    return (
      <span
        className="tnum inline-flex items-center gap-[1px] rounded-md px-1 py-0 text-[10px] font-semibold leading-[18px]"
        style={{
          backgroundColor: `${catColor}18`,
          color: catColor,
          border: `1px solid ${catColor}40`,
        }}
      >
        {label ?? `+${getInitials(shift)}`}
      </span>
    );
  }

  return (
    <span
      className="tnum inline-flex items-center rounded-md px-1 py-0 text-[10px] font-semibold leading-[18px] text-white"
      style={{ backgroundColor: catColor }}
    >
      {label ?? getInitials(shift)}
    </span>
  );
}

interface ShiftEditForm {
  startTime: string;
  endTime: string;
  userId: string;
  location: string;
  notes: string;
  status: ShiftStatus;
}

export function CalendarPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedShifts, setSelectedShifts] = useState<Shift[] | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  // A person's split-day shifts, shown on their own screen within the day view
  const [openGroup, setOpenGroup] = useState<Shift[] | null>(null);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [locationFilter, setLocationFilter] = useState<string>("");

  const [showAddShift, setShowAddShift] = useState(false);

  // Managers and assistant managers see the whole team and can edit shifts
  const { canManageStaff: isManager, canEditStore, storeOptions, calendarStores, homeStore } = usePermissions();
  const userId = useAuthStore((s) => s.user?.id);
  // Assistant managers who also work at another store switch between stores, never both at once
  const oneStoreAtATime = !!calendarStores && calendarStores.length > 1;
  const viewingOtherStore = oneStoreAtATime && !!locationFilter && locationFilter !== homeStore?.name;

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const from = toDateString(new Date(year, month, 1));
  const to = toDateString(new Date(year, month + 1, 0));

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
  const { data: holidays } = useApprovedHolidays(from, to);
  const { data: employees } = useQuery({
    queryKey: ["users", "EMPLOYEE"],
    queryFn: () => userApi.listUsers(STAFF_ROLES),
    enabled: isManager,
  });
  const { data: locations } = useLocations();
  const { canSeeCategoryNames, isOwner } = usePermissions();
  const { data: categories } = useCategories(canSeeCategoryNames);
  const multiStore = (locations?.length ?? 0) > 1;
  const shiftColor = (shift: Shift) => (isManager ? getCatColor(shift) : OWN_SHIFT_COLOR);
  const updateShift = useUpdateShift();
  const deleteShift = useDeleteShift();
  const shiftForm = useForm<ShiftEditForm>();

  const shifts = isManager ? allShifts : myShifts;
  const isLoading = isManager ? allLoading : myLoading;

  const startPadding = (firstDay.getDay() + 6) % 7;

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const getShiftsForDay = (day: Date) => sortShifts(shifts?.filter((s) => isSameDay(s.date, day)) || []);
  // Managers see one pill per person. Employees see a pill per shift, as theirs show the times.
  const getPillsForDay = (dayShifts: Shift[]) =>
    isManager ? groupByPerson(dayShifts).map((g) => g.find((s) => s.crossStoreStatus === "PENDING") ?? g[0]) : dayShifts;
  // The holiday list covers their home store's team, so on another store's calendar show only their own
  const getHolidaysForDay = (day: Date) =>
    holidays?.filter((h) => isSameDay(h.date, day) && (!viewingOtherStore || h.userId === userId)) || [];

  const today = new Date();
  const monthLabel = currentDate.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const handleDayClick = (day: Date, dayShifts: Shift[]) => {
    const dayHolidays = getHolidaysForDay(day);
    if (dayShifts.length > 0 || dayHolidays.length > 0) {
      setSelectedShifts(dayShifts);
      setSelectedDay(day);
      setOpenGroup(null);
    }
  };

  const handleEditShift = (shift: Shift) => {
    setEditingShift(shift);
    shiftForm.reset({
      startTime: shift.startTime,
      endTime: shift.endTime,
      userId: shift.userId || "",
      location: shift.location || "",
      notes: shift.notes || "",
      status: shift.status,
    });
    setShowAdvanced(false);
    setSelectedShifts(null);
  };

  const onSaveShift = (data: ShiftEditForm) => {
    if (!editingShift) return;
    updateShift.mutate(
      { id: editingShift.id, data: { ...data, userId: data.userId || null, status: data.status } },
      { onSuccess: () => setEditingShift(null) },
    );
  };

  const employeeOptions = [
    { value: "", label: "Unassigned" },
    ...(employees?.map((e) => ({ value: e.id, label: `${e.firstName} ${e.lastName}` })) || []),
    // Keep the current person selectable even if they're outside the visible staff list
    ...(editingShift?.user && !employees?.some((e) => e.id === editingShift.userId)
      ? [{ value: editingShift.user.id, label: `${editingShift.user.firstName} ${editingShift.user.lastName}` }]
      : []),
  ];

  const locationOptions = oneStoreAtATime
    ? calendarStores.map((l) => ({ value: l.name === homeStore?.name ? "" : l.name, label: l.name }))
    : [{ value: "", label: "All locations" }, ...(locations?.map((l) => ({ value: l.name, label: l.name })) || [])];

  // One shift in the day view. Nested rows sit under a person's combined bar.
  const renderShiftRow = (shift: Shift, nested = false) => (
    <div
      key={shift.id}
      className={clsx(
        "flex items-center justify-between gap-3 rounded-xl border border-line p-3.5",
        nested && "bg-white",
        isManager && canEditStore(shift.location ?? shift.rota?.location?.name) && "cursor-pointer transition-colors hover:border-line-strong hover:bg-gray-50",
      )}
      onClick={() => isManager && canEditStore(shift.location ?? shift.rota?.location?.name) && handleEditShift(shift)}
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          {shift.status === "AVAILABLE" ? (
            <span className="inline-flex items-center rounded-full border border-dashed border-line-strong bg-line-soft px-2.5 py-0.5 text-xs font-medium text-fg-2">
              Available
            </span>
          ) : (
            <span
              className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{
                backgroundColor: `${shiftColor(shift)}18`,
                color: shiftColor(shift),
              }}
            >
              {shift.status === "ADDITIONAL" ? "Additional" : "Assigned"}
            </span>
          )}
          {shift.user && !nested && (
            <span className="text-xs text-gray-500">{shift.user.firstName} {shift.user.lastName}</span>
          )}
        </div>
        <p className="tnum text-sm font-medium text-fg">
          {shift.startTime} – {shift.endTime}
          {shift.location && ` · ${shift.location}`}
        </p>
        {shift.notes && <p className="text-xs text-gray-500">{shift.notes}</p>}
        {shift.crossStoreStatus === "PENDING" && (
          <p className="text-xs font-medium text-amber-700">Awaiting approval from their home store's manager</p>
        )}
      </div>
      {isManager && canEditStore(shift.location ?? shift.rota?.location?.name) && (
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-fg-3" aria-label="Edit" />
      )}
    </div>
  );

  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Build week grid for desktop
  const weeks = useMemo(() => {
    const cells: (number | null)[] = [];
    for (let i = 0; i < startPadding; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    const result: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) result.push(cells.slice(i, i + 7));
    return result;
  }, [startPadding, daysInMonth]);

  return (
    <>
      <TopBar
        title="Calendar"
        subtitle="Rotas and holidays at a glance"
        actions={
          isManager && (
            <Button onClick={() => setShowAddShift(true)}>
              <Plus className="h-4 w-4" /> Additional shift
            </Button>
          )
        }
      />
      <div className="px-4 pb-10 pt-3 md:px-8 md:pt-0 max-w-[1400px]">
        <div className="bg-white border border-line rounded-card shadow-card overflow-hidden">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={prevMonth}
                aria-label="Previous month"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong bg-white text-fg-2 hover:bg-canvas"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="min-w-[160px] text-center text-[17px] font-semibold tracking-[-0.01em]">
                {monthLabel}
              </div>
              <button
                onClick={nextMonth}
                aria-label="Next month"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong bg-white text-fg-2 hover:bg-canvas"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <Button variant="secondary" size="sm" className="ml-1.5 h-9" onClick={() => setCurrentDate(new Date())}>
                Today
              </Button>
            </div>
            {isManager && (oneStoreAtATime || (locations?.length ?? 0) > 1) && (
              <div className="relative">
                <select
                  aria-label="Store"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className={clsx(compactFieldClass, "cursor-pointer appearance-none pr-8 font-medium")}
                >
                  {locationOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
              </div>
            )}
          </div>

          {isLoading ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <>
              {/* Mobile grid view (Apple Calendar style) */}
              <div className="md:hidden">
                <div className="grid grid-cols-7 px-2">
                  {WEEKDAYS_SHORT.map((wd, i) => (
                    <div key={i} className="py-2 text-center text-[11px] font-medium text-fg-3">
                      {wd}
                    </div>
                  ))}
                </div>
                {weeks.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 border-t border-gray-100 px-2">
                    {week.map((dayNum, di) => {
                      if (!dayNum) {
                        return <div key={`empty-${di}`} className="min-h-[90px]" />;
                      }
                      const day = new Date(year, month, dayNum);
                      const dayShifts = getShiftsForDay(day);
                      const dayPills = getPillsForDay(dayShifts);
                      const dayHolidays = getHolidaysForDay(day);
                      const isToday = isSameDay(day, today);
                      const hasApprovedHoliday = dayHolidays.some((h) => h.status === "APPROVED");
                      const hasPendingHoliday = dayHolidays.some((h) => h.status === "PENDING");
                      const isWeekend = di >= 5;

                      return (
                        <div
                          key={dayNum}
                          className="min-h-[90px] pt-1.5 pb-2 cursor-pointer"
                          onClick={() => handleDayClick(day, dayShifts)}
                        >
                          <div className="flex justify-center mb-1">
                            {isToday ? (
                              <span className="flex h-[28px] w-[28px] items-center justify-center rounded-full bg-ink text-[14px] font-semibold text-white">
                                {dayNum}
                              </span>
                            ) : (
                              <span className={clsx(
                                "w-[28px] h-[28px] text-[14px] font-semibold flex items-center justify-center",
                                isWeekend ? "text-gray-500" : hasApprovedHoliday ? "text-red-500" : "text-gray-800",
                              )}>
                                {dayNum}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-col gap-[3px] items-center overflow-hidden px-0.5">
                            {dayHolidays.filter((h) => h.status === "APPROVED").slice(0, 1).map((h) => (
                              <span key={h.id} className="w-full rounded bg-red-100 text-red-600 text-[10px] font-semibold leading-[14px] px-1 truncate text-center">
                                {h.user ? h.user.firstName : "Off"}
                              </span>
                            ))}
                            {hasPendingHoliday && !hasApprovedHoliday && (
                              <span className="w-2 h-2 rounded-full bg-amber-400" />
                            )}
                            {dayPills.slice(0, hasApprovedHoliday ? 1 : 2).map((s) => (
                              <ShiftPill key={s.id} shift={s} label={isManager ? undefined : s.startTime} color={shiftColor(s)} />
                            ))}
                            {dayPills.length > (hasApprovedHoliday ? 1 : 2) && (
                              <span className="text-[10px] text-gray-500 font-medium">
                                +{dayPills.length - (hasApprovedHoliday ? 1 : 2)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Desktop grid view */}
              <div className="hidden md:block">
                <div className="grid grid-cols-7 border-b border-line bg-gray-50">
                  {WEEKDAYS.map((wd) => (
                    <div key={wd} className="py-2.5 text-center text-xs font-medium text-fg-3">
                      {wd}
                    </div>
                  ))}
                </div>
                {weeks.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 border-b border-gray-100 last:border-0">
                    {week.map((dayNum, di) => {
                      if (!dayNum) {
                        return <div key={`empty-${di}`} className="min-h-[112px] border-l border-line-soft bg-gray-50/60 p-2.5 first:border-l-0" />;
                      }
                      const day = new Date(year, month, dayNum);
                      const dayShifts = getShiftsForDay(day);
                      const dayPills = getPillsForDay(dayShifts);
                      const dayHolidays = getHolidaysForDay(day);
                      const isToday = isSameDay(day, today);
                      const hasApprovedHoliday = dayHolidays.some((h) => h.status === "APPROVED");
                      const hasPendingHoliday = dayHolidays.some((h) => h.status === "PENDING");

                      let bg = "bg-white";
                      if (isToday) bg = "bg-iris-soft/40";
                      if (hasApprovedHoliday) bg = "bg-bad-soft/60";

                      return (
                        <div
                          key={dayNum}
                          className={clsx(
                            "min-h-[112px] cursor-pointer border-l border-line-soft p-2.5 transition-colors first:border-l-0 hover:bg-gray-50",
                            bg,
                          )}
                          onClick={() => handleDayClick(day, dayShifts)}
                        >
                          <div className={clsx(
                            "tnum flex h-6 w-6 items-center justify-center rounded-full text-[13px]",
                            isToday ? "bg-ink font-semibold text-white" : hasApprovedHoliday ? "font-semibold text-bad" : "font-medium text-fg",
                          )}>
                            {dayNum}
                          </div>
                          {dayHolidays.filter((h) => h.status === "APPROVED").map((h) => (
                            <div key={h.id} className="text-xs font-semibold text-red-500 mt-0.5 truncate">
                              {h.user ? h.user.firstName : "Holiday"}
                            </div>
                          ))}
                          {dayShifts.length > 0 && (
                            <div className="mt-1.5 flex flex-col items-start gap-[3px]">
                              {dayPills.slice(0, 3).map((s) => (
                                <ShiftPill key={s.id} shift={s} label={isManager ? undefined : `${s.startTime}–${s.endTime}`} color={shiftColor(s)} />
                              ))}
                              {dayPills.length > 3 && (
                                <span className="text-[10px] text-gray-500 font-medium">
                                  +{dayPills.length - 3} more
                                </span>
                              )}
                            </div>
                          )}
                          {hasPendingHoliday && dayShifts.length === 0 && (
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1 block" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3.5 sm:px-5">
            {!isManager && (
              <div className="flex items-center gap-[7px] text-[13px] text-fg-2">
                <span className="inline-flex items-center rounded-md px-1.5 py-0 text-[10px] font-semibold leading-[18px] text-white" style={{ backgroundColor: OWN_SHIFT_COLOR }}>
                  9:00
                </span>
                Your shift
              </div>
            )}
            {canSeeCategoryNames && categories?.map((c) => (
              <div key={c.id} className="flex items-center gap-[7px] text-[13px] text-fg-2">
                <span className="inline-flex items-center rounded-md px-1.5 py-0 text-[10px] font-semibold leading-[18px] text-white" style={{ backgroundColor: c.color }}>
                  AB
                </span>
                {isOwner && multiStore && c.location ? `${c.name} · ${c.location.name}` : c.name}
              </div>
            ))}
            {isManager && (
              <div className="flex items-center gap-[7px] text-[13px] text-fg-2">
                <span className="inline-flex items-center rounded-md px-1.5 py-0 text-[10px] font-semibold leading-[18px] text-white" style={{ backgroundColor: DEFAULT_CAT_COLOR }}>
                  AB
                </span>
                {canSeeCategoryNames ? "No category" : "Staff"}
              </div>
            )}
            <div className="flex items-center gap-[7px] text-[13px] text-fg-2">
              <span className="inline-flex items-center rounded-md px-1.5 py-0 text-[10px] font-semibold leading-[18px]" style={{ backgroundColor: `${isManager ? DEFAULT_CAT_COLOR : OWN_SHIFT_COLOR}18`, color: isManager ? DEFAULT_CAT_COLOR : OWN_SHIFT_COLOR, border: `1px solid ${isManager ? DEFAULT_CAT_COLOR : OWN_SHIFT_COLOR}40` }}>
                {isManager ? "+AB" : "9:00"}
              </span>
              Additional
            </div>
            <div className="flex items-center gap-[7px] text-[13px] text-fg-2">
              <span className="hatch-open inline-flex items-center rounded-md border border-line px-1.5 py-0 text-[10px] font-semibold leading-[18px] text-fg-2">
                Open
              </span>
              Available
            </div>
            <div className="flex items-center gap-[7px] text-[13px] text-fg-2">
              <span className="w-2 h-2 rounded-full shrink-0 bg-red-400" />
              Approved holiday
            </div>
            <div className="flex items-center gap-[7px] text-[13px] text-fg-2">
              <span className="w-2 h-2 rounded-full shrink-0 bg-amber-400" />
              Requested holiday
            </div>
          </div>
        </div>
      </div>

      {/* Shift details modal */}
      <Modal
        open={!!selectedShifts}
        onClose={() => { setSelectedShifts(null); setSelectedDay(null); setOpenGroup(null); }}
        title={selectedDay ? selectedDay.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : "Shift details"}
      >
        {openGroup && (
          <div>
            <button
              type="button"
              onClick={() => setOpenGroup(null)}
              className="-ml-1.5 -mt-1.5 mb-3 flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] font-medium text-iris hover:bg-iris-soft"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            <h3 className="flex items-baseline gap-2 text-[15px] font-semibold text-gray-900 mb-2.5">
              {openGroup[0].user ? `${openGroup[0].user.firstName} ${openGroup[0].user.lastName}` : "Shifts"}
              <span className="text-xs font-medium text-gray-500">{openGroup.length} shifts</span>
            </h3>
            <div className="space-y-3">{openGroup.map((s) => renderShiftRow(s, true))}</div>
          </div>
        )}
        {!openGroup && selectedDay && getHolidaysForDay(selectedDay).length > 0 && (
          <div className="mb-4 space-y-2">
            {getHolidaysForDay(selectedDay).map((h) => (
              <div
                key={h.id}
                className={clsx(
                  "rounded-lg border px-3 py-2",
                  h.status === "APPROVED" ? "bg-red-50 border-red-200" : "bg-yellow-50 border-yellow-200",
                )}
              >
                <div className="flex items-center gap-2">
                  <p className={clsx("text-sm font-medium", h.status === "APPROVED" ? "text-red-700" : "text-yellow-700")}>
                    {h.status === "APPROVED" ? "Approved Holiday" : "Requested Holiday"}
                  </p>
                  {h.user && (
                    <span className="text-xs text-gray-500">— {h.user.firstName} {h.user.lastName}</span>
                  )}
                </div>
                {h.reason && <p className="text-xs text-gray-500 mt-0.5">{h.reason}</p>}
              </div>
            ))}
          </div>
        )}
        {openGroup ? null : selectedShifts && selectedShifts.length > 0 ? (
          <div className="space-y-5">
            {groupByStore(selectedShifts).map(({ store, shifts: storeShifts }, _i, sections) => (
              <div key={store || "none"}>
                {sections.length > 1 && (
                  <h3 className="flex items-baseline gap-2 text-[15px] font-semibold text-gray-900 mb-2.5">
                    {store || "No store"}
                    <span className="text-xs font-medium text-gray-500">
                      {storeShifts.length} shift{storeShifts.length === 1 ? "" : "s"}
                    </span>
                  </h3>
                )}
                <div className="space-y-3">
            {byStartTime(groupByPerson(storeShifts)).map((group) => {
              if (group.length === 1) return renderShiftRow(group[0]);
              const first = group[0];
              const personKey = `${store}:${first.userId}`;
              const stores = [...new Set(group.map((s) => s.location).filter(Boolean))];
              const statuses = [...new Set(group.map((s) => s.status))];
              return (
                <div key={personKey} className="rounded-xl border border-line">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl p-3.5 text-left cursor-pointer hover:bg-gray-50"
                    onClick={() => setOpenGroup(group)}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
                          style={{ backgroundColor: `${shiftColor(first)}18`, color: shiftColor(first) }}
                        >
                          {statuses.map((st) => (st === "ADDITIONAL" ? "Additional" : "Assigned")).join(" + ")}
                        </span>
                        {first.user && (
                          <span className="text-xs text-gray-500">{first.user.firstName} {first.user.lastName}</span>
                        )}
                      </div>
                      <p className="text-sm text-gray-700">
                        {group
                          .map((s) => `${s.startTime} - ${s.endTime}${stores.length > 1 && s.location ? ` (${s.location})` : ""}`)
                          .join(" : ")}
                        {stores.length === 1 && ` · ${stores[0]}`}
                      </p>
                      {group.some((s) => s.crossStoreStatus === "PENDING") && (
                        <p className="text-xs font-medium text-amber-700">Awaiting approval from their home store's manager</p>
                      )}
                    </div>
                    <span className="flex items-center gap-1 text-xs text-gray-500 shrink-0 ml-3">
                      {group.length} shifts
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </div>
              );
            })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500">No shifts on this day.</p>
        )}
      </Modal>

      {/* Edit shift modal */}
      {isManager && (
        <Modal open={!!editingShift} onClose={() => setEditingShift(null)} title="Edit shift">
          <form onSubmit={shiftForm.handleSubmit(onSaveShift)} className="flex flex-col gap-4">
            <ShiftTemplatePicker
              store={shiftForm.watch("location")}
              selected={{ startTime: shiftForm.watch("startTime"), endTime: shiftForm.watch("endTime") }}
              onPick={(t) => applyShiftTemplate(t, (field, value) => shiftForm.setValue(field, value))}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input id="startTime" label="Start" type="time" {...shiftForm.register("startTime", { required: true })} />
              <Input id="endTime" label="End" type="time" {...shiftForm.register("endTime", { required: true })} />
            </div>
            <Select id="userId" label="Employee" options={employeeOptions} {...shiftForm.register("userId")} />
            <Select
              id="location"
              label="Location"
              options={storeOptions(locations)}
              {...shiftForm.register("location")}
            />
            <Input id="notes" label="Notes" {...shiftForm.register("notes")} />
            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="text-[13px] font-medium text-iris hover:text-iris-hover"
              >
                {showAdvanced ? "Hide status" : "Change status"}
              </button>
              {showAdvanced && (
                <div className="mt-3">
                  <Select
                    id="status"
                    label="Status"
                    options={ALL_STATUSES}
                    {...shiftForm.register("status")}
                  />
                </div>
              )}
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
              <Button
                variant="danger-ghost"
                className="-ml-2 px-2"
                type="button"
                onClick={() => {
                  deleteShift.mutate(editingShift!.id);
                  setEditingShift(null);
                }}
              >
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
              <div className="flex gap-2.5">
                <Button variant="secondary" type="button" onClick={() => setEditingShift(null)}>Cancel</Button>
                <Button type="submit" loading={updateShift.isPending}>Save</Button>
              </div>
            </div>
          </form>
        </Modal>
      )}
      {isManager && <AdditionalShiftModal open={showAddShift} onClose={() => setShowAddShift(false)} />}
    </>
  );
}
