import { useState, useMemo, useCallback, useEffect } from "react";
import { useForm } from "react-hook-form";
import { TopBar } from "../../components/layout/TopBar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Select } from "../../components/ui/Select";
import { Spinner } from "../../components/ui/Spinner";
import { EmptyState } from "../../components/ui/EmptyState";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Segmented } from "../../components/ui/Segmented";
import { compactFieldClass } from "../../components/ui/styles";
import { useRotas, useRota, useCreateRota, usePublishRota, useDeleteRota, useSyncShifts } from "../../hooks/useRotas";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { usePermissions } from "../../hooks/usePermissions";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { addDays, toDateString, formatShortDate, formatRange } from "../../lib/dateUtils";
import { formatHours, partOfDay, shiftHours, toHours } from "../../lib/time";
import { SHIFT_CHIP_COLORS, PENDING_CHIP_COLORS } from "../../lib/constants";
import { CalendarPlus, ChevronLeft, ChevronRight, ChevronsUpDown, Plus, Send, Trash2, Save } from "lucide-react";
import type { Shift, ShiftStatus, User } from "../../types";
import clsx from "clsx";
import { STAFF_ROLES } from "../../types";
import { ShiftTemplatePicker } from "../../components/shifts/ShiftTemplatePicker";
import { applyShiftTemplate } from "../../lib/shiftTemplates";

const ALL_STATUSES: { value: ShiftStatus; label: string }[] = [
  { value: "ASSIGNED", label: "Assigned" },
  { value: "ADDITIONAL", label: "Additional" },
  { value: "AVAILABLE", label: "Available" },
];

interface LocalShift {
  localId: string;
  userId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
  notes: string | null;
  status: ShiftStatus;
  // PENDING while waiting for a visiting staff member's home store manager to approve
  crossStoreStatus?: Shift["crossStoreStatus"];
}

interface ShiftForm {
  startTime: string;
  endTime: string;
  userId: string;
  location: string;
  notes: string;
  status: ShiftStatus;
}

interface NewRotaForm {
  name: string;
  startDate: string;
  locationId: string;
}

let nextLocalId = 1;
function genLocalId() {
  return `local-${nextLocalId++}`;
}

function serverShiftsToLocal(shifts: Shift[]): LocalShift[] {
  return shifts.map((s) => ({
    localId: genLocalId(),
    userId: s.userId,
    date: toDateString(new Date(s.date)),
    startTime: s.startTime,
    endTime: s.endTime,
    location: s.location,
    notes: s.notes,
    status: s.status,
    crossStoreStatus: s.crossStoreStatus,
  }));
}

const hoursOf = (shifts: LocalShift[]) => shifts.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
const byStart = (a: LocalShift, b: LocalShift) => toHours(a.startTime) - toHours(b.startTime);

function chipClass(s: LocalShift) {
  return s.crossStoreStatus === "PENDING" ? PENDING_CHIP_COLORS : SHIFT_CHIP_COLORS[s.status];
}

function chipDetail(s: LocalShift) {
  if (s.crossStoreStatus === "PENDING") return "Awaiting approval";
  if (s.status === "AVAILABLE") return "Available";
  const h = formatHours(shiftHours(s.startTime, s.endTime));
  return s.status === "ADDITIONAL" ? `${h} · Additional` : h;
}

export function RotaBuilderPage() {
  const { data: rotas } = useRotas();
  const { data: allEmployees } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const { canEditStoreId, storeOptions } = usePermissions();
  const isDesktop = useIsDesktop();
  const [selectedRotaId, setSelectedRotaId] = useState<string | null>(null);
  const { data: selectedRota, isLoading: rotaLoading } = useRota(selectedRotaId);
  const createRota = useCreateRota();
  const publishRota = usePublishRota();
  const deleteRota = useDeleteRota();
  const syncShifts = useSyncShifts();

  const [showNewRota, setShowNewRota] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingShift, setEditingShift] = useState<{ date: string; shift?: LocalShift } | null>(null);
  const [copyTargetDays, setCopyTargetDays] = useState<string[]>([]);
  const [dragShift, setDragShift] = useState<LocalShift | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const [weekIndex, setWeekIndex] = useState(0);
  const [dayIndex, setDayIndex] = useState(0);
  const newRotaForm = useForm<NewRotaForm>();
  const shiftForm = useForm<ShiftForm>();

  const [localShifts, setLocalShifts] = useState<LocalShift[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [serverSnapshotKey, setServerSnapshotKey] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedRota?.shifts) {
      setLocalShifts([]);
      setHasUnsavedChanges(false);
      setServerSnapshotKey(null);
      return;
    }
    const key = selectedRota.shifts.map((s) => s.id).sort().join(",");
    if (key !== serverSnapshotKey) {
      setLocalShifts(serverShiftsToLocal(selectedRota.shifts));
      setHasUnsavedChanges(false);
      setServerSnapshotKey(key);
    }
  }, [selectedRota?.shifts, serverSnapshotKey]);

  // Store managers only build rotas for the stores they run
  const draftRotas = rotas?.filter((r) => r.status === "DRAFT" && canEditStoreId(r.locationId)) || [];

  // The store's staff, people who also work there, and anyone already on this rota (so no shift is hidden)
  const employees = useMemo(() => {
    if (!allEmployees) return [];
    const storeId = selectedRota?.locationId;
    if (!storeId) return allEmployees;
    const onRota = new Set(localShifts.map((s) => s.userId));
    return allEmployees
      .filter((e) => e.locationId === storeId || e.workStores?.some((w) => w.locationId === storeId) || onRota.has(e.id))
      .sort((a, b) => Number(a.locationId !== storeId) - Number(b.locationId !== storeId));
  }, [allEmployees, selectedRota?.locationId, localShifts]);

  const days = useMemo(() => {
    if (!selectedRota) return [];
    const start = new Date(selectedRota.startDate);
    const end = new Date(selectedRota.endDate);
    const result: Date[] = [];
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      result.push(new Date(d));
    }
    return result;
  }, [selectedRota]);

  // The rota a week at a time
  const weeks = useMemo(() => {
    const out: Date[][] = [];
    for (let i = 0; i < days.length; i += 7) out.push(days.slice(i, i + 7));
    return out;
  }, [days]);

  // Start on the week (and, on phones, the day) that contains today, else the first
  useEffect(() => {
    const todayIdx = days.findIndex((d) => toDateString(d) === toDateString(new Date()));
    setDayIndex(Math.max(todayIdx, 0));
    setWeekIndex(todayIdx >= 0 ? Math.floor(todayIdx / 7) : 0);
  }, [days]);

  const visibleDays = weeks[weekIndex] ?? [];
  const shiftsOn = (date: string) => localShifts.filter((s) => s.date === date);
  const getShiftsForCell = (employeeId: string, date: string) =>
    localShifts.filter((s) => s.userId === employeeId && s.date === date).sort(byStart);
  const employeeById = useMemo(() => new Map((allEmployees ?? []).map((e) => [e.id, e])), [allEmployees]);

  const onCreateRota = (data: NewRotaForm) => {
    const start = new Date(data.startDate);
    const end = addDays(start, 13);
    createRota.mutate(
      {
        name: data.name || undefined,
        startDate: data.startDate,
        endDate: toDateString(end),
        locationId: data.locationId || undefined,
      },
      {
        onSuccess: (rota) => {
          setSelectedRotaId(rota.id);
          setShowNewRota(false);
          newRotaForm.reset();
        },
      },
    );
  };

  const addLocalShift = (shift: Omit<LocalShift, "localId">) => {
    setLocalShifts((prev) => [...prev, { ...shift, localId: genLocalId() }]);
    setHasUnsavedChanges(true);
  };

  const updateLocalShift = (localId: string, updates: Partial<LocalShift>) => {
    setLocalShifts((prev) => prev.map((s) => (s.localId === localId ? { ...s, ...updates } : s)));
    setHasUnsavedChanges(true);
  };

  const deleteLocalShift = (localId: string) => {
    setLocalShifts((prev) => prev.filter((s) => s.localId !== localId));
    setHasUnsavedChanges(true);
  };

  const openEditor = (date: string, shift?: LocalShift, userId?: string | null) => {
    setEditingShift({ date, shift });
    setCopyTargetDays([]);
    shiftForm.reset(
      shift
        ? {
            startTime: shift.startTime,
            endTime: shift.endTime,
            userId: shift.userId || "",
            location: shift.location || "",
            notes: shift.notes || "",
            status: shift.status,
          }
        : {
            startTime: "09:00",
            endTime: "17:00",
            userId: userId ?? "",
            location: selectedRota?.location?.name || "",
            notes: "",
            status: "ASSIGNED",
          },
    );
  };

  // Saves the shift, and the same shift on any other days picked under "Also add on"
  const onSaveShift = (data: ShiftForm) => {
    if (!editingShift) return;
    const values = {
      startTime: data.startTime,
      endTime: data.endTime,
      userId: data.userId || null,
      location: data.location || null,
      notes: data.notes || null,
      status: data.status,
    };
    if (editingShift.shift) {
      updateLocalShift(editingShift.shift.localId, values);
    } else {
      addLocalShift({ date: editingShift.date, ...values });
    }
    for (const targetDate of copyTargetDays) {
      addLocalShift({ date: targetDate, ...values });
    }
    setCopyTargetDays([]);
    setEditingShift(null);
  };

  const handleDrop = useCallback(
    (targetEmployeeId: string, targetDate: string) => {
      if (!dragShift) return;
      addLocalShift({
        date: targetDate,
        startTime: dragShift.startTime,
        endTime: dragShift.endTime,
        userId: targetEmployeeId,
        location: dragShift.location,
        notes: dragShift.notes,
        status: dragShift.status,
      });
      setDragShift(null);
      setDragOverCell(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dragShift],
  );

  const shiftsPayload = () =>
    localShifts.map((s) => ({
      userId: s.userId,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.location,
      notes: s.notes,
      status: s.status,
    }));

  const handleSaveDraft = () => {
    if (!selectedRotaId) return;
    syncShifts.mutate(
      { rotaId: selectedRotaId, shifts: shiftsPayload() },
      {
        onSuccess: () => {
          setHasUnsavedChanges(false);
          setServerSnapshotKey(null);
        },
      },
    );
  };

  const handlePublish = () => {
    if (!selectedRotaId) return;
    if (hasUnsavedChanges) {
      syncShifts.mutate(
        { rotaId: selectedRotaId, shifts: shiftsPayload() },
        {
          onSuccess: () => {
            setHasUnsavedChanges(false);
            setServerSnapshotKey(null);
            publishRota.mutate(selectedRotaId);
          },
        },
      );
    } else {
      publishRota.mutate(selectedRotaId);
    }
  };

  const employeeOptions = [
    { value: "", label: "Unassigned" },
    ...(allEmployees?.map((e) => ({
      value: e.id,
      label: `${e.firstName} ${e.lastName}${e.location ? ` (${e.location.name})` : ""}`,
    })) || []),
  ];

  // New rotas can only be for stores this person runs
  const locationOptions = storeOptions(locations, "id").map((o) => (o.value ? o : { ...o, label: "All locations" }));

  const isDraft = selectedRota?.status === "DRAFT";
  const editable = !!selectedRota && isDraft && !rotaLoading;
  const visiting = (emp: User) => !!selectedRota?.locationId && emp.locationId !== selectedRota.locationId;
  const rotaTitle = selectedRota ? formatRange(selectedRota.startDate, selectedRota.endDate) : "Rota builder";
  const editingEmployee = editingShift ? employeeById.get(shiftForm.watch("userId")) : undefined;
  const busy = syncShifts.isPending || publishRota.isPending;

  const saveActions = editable && (
    <>
      <Button variant="secondary" onClick={handleSaveDraft} disabled={!hasUnsavedChanges} loading={syncShifts.isPending && !publishRota.isPending}>
        <Save className="h-4 w-4" /> Save draft
      </Button>
      <Button onClick={handlePublish} disabled={busy} loading={publishRota.isPending}>
        <Send className="h-4 w-4" /> Publish rota
      </Button>
    </>
  );

  const statusPill = selectedRota &&
    (isDraft ? (
      hasUnsavedChanges ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-medium text-warn">
          <span className="h-1.5 w-1.5 rounded-full bg-warn-line" />
          Draft · unsaved changes
        </span>
      ) : (
        <Badge variant="gray">Draft · saved</Badge>
      )
    ) : (
      <Badge variant="green">Published</Badge>
    ));

  const weekLabel = (w: Date[], i: number) =>
    w.length ? `Week ${i + 1} · ${w[0].getDate()}–${formatShortDate(w[w.length - 1])}` : `Week ${i + 1}`;

  return (
    <>
      <TopBar eyebrow={selectedRota ? "Rota builder" : undefined} title={rotaTitle} actions={isDesktop ? saveActions : undefined} />

      <div className="flex max-w-[1600px] flex-col gap-4 px-4 pb-32 pt-3 md:px-8 md:pb-10 md:pt-0">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:flex-none">
              <select
                aria-label="Rota"
                value={selectedRotaId || ""}
                onChange={(e) => setSelectedRotaId(e.target.value || null)}
                className={clsx(compactFieldClass, "h-[38px] w-full cursor-pointer appearance-none pr-9 text-sm font-medium sm:w-auto")}
              >
                <option value="">Select a draft rota…</option>
                {draftRotas.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name || `${formatShortDate(r.startDate)} – ${formatShortDate(r.endDate)}`}
                    {r.location ? ` · ${r.location.name}` : ""}
                  </option>
                ))}
              </select>
              <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
            </div>
            {selectedRota?.location && (
              <span className="hidden rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium text-fg-2 sm:inline">
                {selectedRota.location.name}
              </span>
            )}
            {statusPill}
          </div>
          <div className="flex items-center gap-2">
            {editable && (
              <Button variant="secondary" onClick={() => setConfirmDelete(true)} aria-label="Delete rota" title="Delete rota" className="w-[38px] px-0 hover:border-bad-line hover:bg-bad-soft hover:text-bad">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <Button variant="secondary" onClick={() => setShowNewRota(true)}>
              <Plus className="h-4 w-4" /> New rota
            </Button>
          </div>
        </div>

        {editable && weeks.length > 1 && isDesktop && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label="Week"
              value={String(weekIndex)}
              onChange={(v) => setWeekIndex(Number(v))}
              options={weeks.map((w, i) => ({
                value: String(i),
                label: (
                  <>
                    Week {i + 1} <span className="font-normal text-fg-2">{w[0].getDate()}–{formatShortDate(w[w.length - 1])}</span>
                  </>
                ),
              }))}
            />
            <div className="flex flex-wrap items-center gap-4 text-xs text-fg-2">
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-iris-tint" />Assigned</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#ddf3e9]" />Additional</span>
              <span className="inline-flex items-center gap-1.5"><span className="hatch-open h-3 w-3 rounded border border-line" />Available</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-dashed border-warn-line bg-warn-soft" />Awaiting approval</span>
            </div>
          </div>
        )}

        {!selectedRotaId ? (
          <div className="rounded-card border border-line bg-white shadow-card">
            <EmptyState
              icon={CalendarPlus}
              title="Select or create a rota"
              description="Choose a draft rota to edit, or start a new two-week rota."
              action={
                <Button onClick={() => setShowNewRota(true)}>
                  <Plus className="h-4 w-4" /> New rota
                </Button>
              }
            />
          </div>
        ) : rotaLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : selectedRota && selectedRota.status === "PUBLISHED" ? (
          <div className="flex items-center gap-3 rounded-card border border-line bg-white px-5 py-4 shadow-card">
            <Badge variant="green">Published</Badge>
            <p className="text-sm text-fg-2">This rota is published and can't be edited.</p>
          </div>
        ) : isDesktop ? (
          /* Desktop: a week of people × days */
          <div className="rounded-card border border-line bg-white shadow-card">
            <div className="overflow-x-auto rounded-t-card">
              <div className="min-w-[980px]">
                <div className="grid border-b border-line" style={{ gridTemplateColumns: "200px repeat(7, minmax(100px, 1fr)) 72px" }}>
                  <div className="flex items-end px-4 pb-3 pt-3.5 text-[13px] font-semibold">
                    Team <span className="ml-1.5 font-normal text-fg-3">{employees.length}</span>
                  </div>
                  {visibleDays.map((day) => {
                    const ds = toDateString(day);
                    const onDay = shiftsOn(ds);
                    const weekend = day.getDay() === 0 || day.getDay() === 6;
                    const today = ds === toDateString(new Date());
                    return (
                      <div key={ds} className={clsx("tnum border-l border-line-soft px-2.5 py-3", weekend && "bg-gray-50")}>
                        <div className={clsx("text-xs", today ? "font-semibold text-iris" : "text-fg-3")}>
                          {day.toLocaleDateString("en-GB", { weekday: "short" })}{today && " · Today"}
                        </div>
                        <div className="text-base font-semibold tracking-[-0.01em]">{day.getDate()}</div>
                        <div className="mt-0.5 text-xs text-fg-3">
                          {new Set(onDay.filter((s) => s.userId).map((s) => s.userId)).size} on · {formatHours(hoursOf(onDay.filter((s) => s.userId)))}
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex items-end justify-end pb-3 pr-4 text-xs text-fg-3">Hours</div>
                </div>

                {employees.map((emp) => {
                  const weekShifts = visibleDays.flatMap((d) => getShiftsForCell(emp.id, toDateString(d)));
                  return (
                    <div key={emp.id} className="grid border-b border-line-soft" style={{ gridTemplateColumns: "200px repeat(7, minmax(100px, 1fr)) 72px" }}>
                      <div className="flex min-w-0 items-center gap-2.5 px-4 py-2">
                        <Avatar firstName={emp.firstName} lastName={emp.lastName} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{emp.firstName} {emp.lastName}</div>
                          {emp.location && (
                            <div className={clsx("truncate text-xs", visiting(emp) ? "text-iris" : "text-fg-3")}>
                              {visiting(emp) ? `Visiting · ${emp.location.name}` : emp.location.name}
                            </div>
                          )}
                        </div>
                      </div>
                      {visibleDays.map((day) => {
                        const dateStr = toDateString(day);
                        const shifts = getShiftsForCell(emp.id, dateStr);
                        const weekend = day.getDay() === 0 || day.getDay() === 6;
                        return (
                          <div
                            key={dateStr}
                            className={clsx(
                              "group relative flex min-h-[58px] flex-col justify-center gap-1 border-l border-line-soft p-1.5",
                              weekend && "bg-gray-50",
                              dragOverCell === `${emp.id}-${dateStr}` && "bg-iris-soft ring-2 ring-inset ring-indigo-300",
                            )}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverCell(`${emp.id}-${dateStr}`);
                            }}
                            onDragLeave={() => setDragOverCell(null)}
                            onDrop={(e) => {
                              e.preventDefault();
                              handleDrop(emp.id, dateStr);
                            }}
                          >
                            {shifts.map((s) => (
                              <button
                                key={s.localId}
                                draggable
                                onDragStart={(e) => {
                                  setDragShift(s);
                                  e.dataTransfer.effectAllowed = "copy";
                                }}
                                onDragEnd={() => {
                                  setDragShift(null);
                                  setDragOverCell(null);
                                }}
                                onClick={() => openEditor(dateStr, s)}
                                className={clsx(
                                  "tnum w-full cursor-grab rounded-lg border px-2 py-1.5 text-left transition-[filter] hover:brightness-[0.97] active:cursor-grabbing",
                                  chipClass(s),
                                  editingShift?.shift?.localId === s.localId && "ring-2 ring-iris ring-offset-2",
                                )}
                                title={s.crossStoreStatus === "PENDING" ? "Waiting for their home store manager to approve" : s.notes || undefined}
                                aria-label={`${emp.firstName} ${emp.lastName}, ${s.startTime} to ${s.endTime}. Edit shift`}
                              >
                                <span className="block text-[12.5px] font-semibold leading-4">{s.startTime} – {s.endTime}</span>
                                <span className="block truncate text-[11.5px] leading-[15px]">{chipDetail(s)}</span>
                              </button>
                            ))}
                            {/* Empty days show "Add" on hover; days with a shift get a small + in the corner */}
                            <button
                              onClick={() => openEditor(dateStr, undefined, emp.id)}
                              aria-label={`Add shift for ${emp.firstName} on ${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}`}
                              className={clsx(
                                "items-center justify-center gap-1 border-line-strong text-fg-2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100",
                                shifts.length
                                  ? "absolute right-1 top-1 z-[1] flex h-6 w-6 rounded-full border bg-white shadow-card hover:text-fg"
                                  : "flex h-11 w-full rounded-lg border border-dashed text-[12.5px] font-medium hover:bg-white",
                              )}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {!shifts.length && "Add"}
                            </button>
                          </div>
                        );
                      })}
                      <div className="tnum flex items-center justify-end pr-4 text-sm font-semibold">{formatHours(hoursOf(weekShifts))}</div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="tnum flex flex-wrap justify-between gap-3 px-4 py-3 text-[13px] text-fg-3">
              <span>Drag a shift onto another day to copy it · click to edit</span>
              <span>
                {weeks.length > 1 ? `Week ${weekIndex + 1}: ` : ""}
                <strong className="font-semibold text-fg">
                  {visibleDays.reduce((n, d) => n + shiftsOn(toDateString(d)).length, 0)} shifts ·{" "}
                  {formatHours(hoursOf(visibleDays.flatMap((d) => shiftsOn(toDateString(d)).filter((s) => s.userId))))}
                </strong>
              </span>
            </div>
          </div>
        ) : (
          /* Phones: one day at a time */
          <MobileDayView
            days={days}
            weeks={weeks}
            dayIndex={dayIndex}
            setDayIndex={setDayIndex}
            shiftsOn={shiftsOn}
            employeeById={employeeById}
            weekLabel={weekLabel}
            onAdd={(date) => openEditor(date)}
            onEdit={(date, s) => openEditor(date, s)}
          />
        )}
      </div>

      {/* Phones: save and publish stay in reach above the tab bar */}
      {editable && !isDesktop && (
        <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-40 flex items-center gap-2 rounded-card bg-ink py-2 pl-4 pr-2 text-white shadow-float">
          <span className="flex flex-1 items-center gap-2 text-[13px] font-medium">
            <span className={clsx("h-[7px] w-[7px] rounded-full", hasUnsavedChanges ? "bg-warn-light" : "bg-ok-bright")} />
            {hasUnsavedChanges ? "Unsaved changes" : "All changes saved"}
          </span>
          <button
            onClick={handleSaveDraft}
            disabled={!hasUnsavedChanges || busy}
            className="h-9 rounded-[10px] bg-ink-2 px-3.5 text-[13px] font-medium disabled:opacity-50"
          >
            Save
          </button>
          <button onClick={handlePublish} disabled={busy} className="h-9 rounded-[10px] bg-iris px-3.5 text-[13px] font-semibold disabled:opacity-50">
            Publish
          </button>
        </div>
      )}

      <Modal open={showNewRota} onClose={() => setShowNewRota(false)} title="New rota" description="A rota covers two weeks, starting on a Monday">
        <form onSubmit={newRotaForm.handleSubmit(onCreateRota)} className="flex flex-col gap-4">
          <Input id="rotaName" label="Name (optional)" placeholder="e.g. Christmas" {...newRotaForm.register("name")} />
          <Input id="startDate" label="Start date (Monday)" type="date" {...newRotaForm.register("startDate", { required: true })} />
          <Select id="locationId" label="Store (optional)" options={locationOptions} {...newRotaForm.register("locationId")} />
          <p className="text-[13px] text-fg-3">If you pick a store, only people who work there are shown.</p>
          <div className="-mx-[22px] -mb-[22px] flex justify-end gap-2.5 border-t border-line px-[22px] pb-4 pt-4">
            <Button variant="secondary" type="button" onClick={() => setShowNewRota(false)}>Cancel</Button>
            <Button type="submit" loading={createRota.isPending}>Create rota</Button>
          </div>
        </form>
      </Modal>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this draft rota?" description={`${rotaTitle}${selectedRota?.location ? ` · ${selectedRota.location.name}` : ""}`}>
        <p className="text-sm text-fg-2">Its {localShifts.length} shifts will be removed. This can't be undone.</p>
        <div className="-mx-[22px] -mb-[22px] mt-5 flex justify-end gap-2.5 border-t border-line px-[22px] pb-4 pt-4">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button
            variant="danger"
            loading={deleteRota.isPending}
            onClick={() =>
              deleteRota.mutate(selectedRotaId!, {
                onSuccess: () => {
                  setConfirmDelete(false);
                  setSelectedRotaId(null);
                },
              })
            }
          >
            Delete rota
          </Button>
        </div>
      </Modal>

      <Modal
        open={!!editingShift}
        onClose={() => setEditingShift(null)}
        variant="panel"
        title={editingShift?.shift ? "Edit shift" : "Add shift"}
        description={
          editingShift
            ? `${editingEmployee ? `${editingEmployee.firstName} ${editingEmployee.lastName} · ` : ""}${new Date(editingShift.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`
            : undefined
        }
      >
        <form onSubmit={shiftForm.handleSubmit(onSaveShift)} className="flex flex-col gap-4">
          <Select id="userId" label="Employee" options={employeeOptions} {...shiftForm.register("userId")} />
          <ShiftTemplatePicker
            store={shiftForm.watch("location")}
            selected={{ startTime: shiftForm.watch("startTime"), endTime: shiftForm.watch("endTime") }}
            onPick={(t) => applyShiftTemplate(t, (field, value) => shiftForm.setValue(field, value))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input id="startTime" label="Start" type="time" {...shiftForm.register("startTime", { required: true })} />
            <Input id="endTime" label="End" type="time" {...shiftForm.register("endTime", { required: true })} />
          </div>
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-fg-2">Status</div>
            <Segmented
              label="Status"
              className="flex w-full"
              value={shiftForm.watch("status") ?? "ASSIGNED"}
              onChange={(v) => shiftForm.setValue("status", v)}
              options={ALL_STATUSES}
            />
          </div>
          <Select id="location" label="Location" options={storeOptions(locations)} {...shiftForm.register("location")} />
          <Input id="notes" label="Note" placeholder="Anything they should know" {...shiftForm.register("notes")} />

          {days.length > 1 && editingShift && (
            <div>
              <div className="mb-2 text-[13px] font-medium text-fg-2">Also add on</div>
              <div className="space-y-2">
                {weeks.map((w, wi) => (
                  <div key={wi}>
                    {weeks.length > 1 && <div className="mb-1 text-xs text-fg-3">Week {wi + 1}</div>}
                    <div className="tnum grid grid-cols-7 gap-1">
                      {w.map((day) => {
                        const ds = toDateString(day);
                        const isSelected = copyTargetDays.includes(ds);
                        const isCurrent = ds === editingShift.date;
                        return (
                          <button
                            key={ds}
                            type="button"
                            disabled={isCurrent}
                            aria-pressed={isSelected}
                            aria-label={day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}
                            onClick={() => setCopyTargetDays((prev) => (isSelected ? prev.filter((d) => d !== ds) : [...prev, ds]))}
                            className={clsx(
                              "flex h-11 flex-col items-center justify-center rounded-lg border text-[11px] font-semibold leading-tight transition-colors",
                              isCurrent && "border-ink bg-ink text-white",
                              !isCurrent && isSelected && "border-iris bg-iris-soft text-iris-ink",
                              !isCurrent && !isSelected && "border-line-strong bg-white text-fg-2 hover:border-indigo-300",
                            )}
                          >
                            <span>{day.toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
                            <span className="text-[13px]">{day.getDate()}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="-mx-[22px] -mb-[22px] mt-1 flex items-center gap-2 border-t border-line px-[22px] pb-4 pt-4">
            {editingShift?.shift && (
              <Button
                variant="danger-ghost"
                type="button"
                className="-ml-2 px-2"
                onClick={() => {
                  deleteLocalShift(editingShift.shift!.localId);
                  setEditingShift(null);
                }}
              >
                Delete
              </Button>
            )}
            <div className="ml-auto flex gap-2">
              <Button variant="secondary" type="button" onClick={() => setEditingShift(null)}>Cancel</Button>
              <Button type="submit">{copyTargetDays.length ? `Save · ${copyTargetDays.length + 1} days` : "Save"}</Button>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}

interface MobileDayViewProps {
  days: Date[];
  weeks: Date[][];
  dayIndex: number;
  setDayIndex: (i: number) => void;
  shiftsOn: (date: string) => LocalShift[];
  employeeById: Map<string, User>;
  weekLabel: (w: Date[], i: number) => string;
  onAdd: (date: string) => void;
  onEdit: (date: string, s: LocalShift) => void;
}

// Phone layout for the rota: pick a day, see who's on grouped by part of the day, tap to edit
function MobileDayView({ days, weeks, dayIndex, setDayIndex, shiftsOn, employeeById, weekLabel, onAdd, onEdit }: MobileDayViewProps) {
  const day = days[dayIndex];
  if (!day) return null;
  const weekIdx = Math.floor(dayIndex / 7);
  const week = weeks[weekIdx] ?? [];
  const dateStr = toDateString(day);
  const shifts = [...shiftsOn(dateStr)].sort(byStart);
  const people = new Set(shifts.filter((s) => s.userId).map((s) => s.userId)).size;
  const groups = (["Morning", "Afternoon", "Evening"] as const)
    .map((label) => ({ label, shifts: shifts.filter((s) => partOfDay(s.startTime) === label) }))
    .filter((g) => g.shifts.length > 0);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <button
            aria-label="Previous week"
            disabled={weekIdx === 0}
            onClick={() => setDayIndex((weekIdx - 1) * 7)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-2 disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="tnum text-[13px] font-semibold">{weekLabel(week, weekIdx)}</span>
          <button
            aria-label="Next week"
            disabled={weekIdx >= weeks.length - 1}
            onClick={() => setDayIndex((weekIdx + 1) * 7)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-2 disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="tnum grid grid-cols-7 gap-1 text-center">
          {week.map((d, i) => {
            const idx = weekIdx * 7 + i;
            const selected = idx === dayIndex;
            const count = new Set(shiftsOn(toDateString(d)).filter((s) => s.userId).map((s) => s.userId)).size;
            return (
              <button
                key={d.toISOString()}
                onClick={() => setDayIndex(idx)}
                aria-pressed={selected}
                aria-label={`${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}, ${count} people`}
                className={clsx(
                  "flex h-16 flex-col items-center justify-center rounded-xl border",
                  selected ? "border-ink bg-ink text-white" : "border-line bg-white text-fg",
                )}
              >
                <span className="text-[11px] font-medium opacity-70">{d.toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
                <span className="text-base font-semibold leading-5">{d.getDate()}</span>
                <span className="text-[11px] opacity-70">{count} on</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">{day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}</h2>
          <p className="tnum text-[13px] text-fg-3">
            {people} {people === 1 ? "person" : "people"} · {formatHours(hoursOf(shifts.filter((s) => s.userId)))}
          </p>
        </div>
        <button onClick={() => onAdd(dateStr)} className="inline-flex h-[38px] items-center gap-1.5 rounded-[11px] bg-iris-soft px-3.5 text-sm font-semibold text-iris-ink">
          <Plus className="h-4 w-4" strokeWidth={2.4} /> Add shift
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-card border border-line bg-white shadow-card">
          <EmptyState icon={CalendarPlus} title="No shifts yet" description="Add the first shift for this day." />
        </div>
      ) : (
        <div className="overflow-hidden rounded-card border border-line bg-white shadow-card">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="border-b border-line-soft bg-gray-50 px-3.5 py-2 text-xs font-semibold text-fg-2">
                {g.label} · {g.shifts.length}
              </div>
              {g.shifts.map((s) => {
                const emp = s.userId ? employeeById.get(s.userId) : undefined;
                const start = toHours(s.startTime);
                const len = shiftHours(s.startTime, s.endTime);
                return (
                  <button
                    key={s.localId}
                    onClick={() => onEdit(dateStr, s)}
                    className="flex w-full items-center gap-3 border-b border-line-soft px-3.5 py-2.5 text-left last:border-b-0"
                  >
                    <Avatar firstName={emp?.firstName ?? "Open"} lastName={emp?.lastName ?? ""} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{emp ? `${emp.firstName} ${emp.lastName}` : "Open shift"}</span>
                      <span className="tnum block text-[13px] text-fg-3">
                        {s.startTime} – {s.endTime} · {chipDetail(s)}
                      </span>
                    </span>
                    <span className="relative h-2 w-24 flex-shrink-0 rounded-full bg-line-soft">
                      <span
                        className={clsx(
                          "absolute inset-y-0 rounded-full",
                          s.crossStoreStatus === "PENDING" ? "bg-warn-line" : s.status === "ADDITIONAL" ? "bg-ok" : s.status === "AVAILABLE" ? "bg-line-strong" : "bg-iris",
                        )}
                        style={{ left: `${(Math.max(start - 6, 0) / 17) * 100}%`, width: `${(Math.min(len, 23 - start) / 17) * 100}%` }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
