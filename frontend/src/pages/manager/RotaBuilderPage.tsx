import { useState, useMemo, useCallback, useEffect, useRef, type CSSProperties } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Select } from "../../components/ui/Select";
import { GridSkeleton } from "../../components/ui/Skeleton";
import { DateField } from "../../components/ui/DatePicker";
import { confirmAction } from "../../lib/confirm";
import { toast } from "../../components/ui/Toast";
import { ShiftSheet, type ShiftValues } from "../../components/shifts/ShiftSheet";
import { fitHours } from "../../components/timeline/fitHours";
import { EmptyState } from "../../components/ui/EmptyState";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Segmented } from "../../components/ui/Segmented";
import { buttonClass, compactFieldClass } from "../../components/ui/styles";
import { useRotas, useRota, useCreateRota, usePublishRota, useDeleteRota, useSyncShifts } from "../../hooks/useRotas";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { useRoles } from "../../hooks/useRoles";
import { useApprovedHolidays } from "../../hooks/useHolidays";
import { useRotaLength } from "../../hooks/useRotaLength";
import { useLabourCost, useTeamAvailability } from "../../hooks/useTime";
import { availabilityClash } from "../../lib/availabilityRules";
import { pounds } from "../../lib/money";
import * as rotaApi from "../../api/rota.api";
import { PeopleEachDay } from "../../components/roles/PeopleEachDay";
import { useFeatures } from "../../hooks/useFeatures";
import { usePermissions } from "../../hooks/usePermissions";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { addDays, toDateString, formatShortDate, formatRange, fromDateString, getMonday } from "../../lib/dateUtils";
import { rotaEnd, weeksLabel } from "../../lib/rotaLength";
import { formatHours, partOfDay, shiftHours, toHours } from "../../lib/time";
import { SHIFT_CHIP_COLORS, PENDING_CHIP_COLORS } from "../../lib/constants";
import { canDo, needsAt } from "../../lib/roles";
import { BESIDE_ROLES_COLOR, tint, tintSolid } from "../../components/calendar/calendarUtils";
import { AlertTriangle, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Copy, Ellipsis, Plus, RotateCcw, Send, Tags, Target, Trash2, Undo2 } from "lucide-react";
import { ActionSheet } from "../../phone/ActionSheet";
import { BarButton } from "../../phone/ui";
import type { JobRole, Rota, Shift, ShiftStatus, User } from "../../types";
import clsx from "clsx";
import { PersonLink } from "../../components/people/PersonLink";
import { useStoreView } from "../../hooks/useStoreView";
import { useTabStores } from "../../hooks/useTabStores";
import { StorePicker } from "../../components/layout/StorePicker";
import { STAFF_ROLES } from "../../types";
import { term } from "../../lib/terms";

// More than this in a week gets flagged before publishing
const LONG_WEEK_HOURS = 48;

interface LocalShift {
  localId: string;
  userId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
  notes: string | null;
  // Its own role, when that isn't just the person's main one
  categoryId: string | null;
  status: ShiftStatus;
  // PENDING while waiting for a visiting staff member's home store manager to approve
  crossStoreStatus?: Shift["crossStoreStatus"];
}

interface NewRotaForm {
  name: string;
  startDate: string;
  locationId: string;
}

// A role the day is short of, and by how many
interface Gap {
  role: JobRole;
  missing: number;
}

// Something to check before publishing, tied to a shift
interface RotaWarning {
  localId: string;
  userId: string;
  date: string;
  text: string;
}

// Overlapping shifts, counting an overnight one against the next morning
const clashesOnAnyDay = (a: LocalShift, b: LocalShift) => {
  const gap = Math.round((fromDateString(b.date).getTime() - fromDateString(a.date).getTime()) / 86_400_000) * 24;
  if (Math.abs(gap) > 24) return false;
  const [a1, b1] = [toHours(a.startTime), gap + toHours(b.startTime)];
  return a1 < b1 + shiftHours(b.startTime, b.endTime) && b1 < a1 + shiftHours(a.startTime, a.endTime);
};

// Monday = 0
const weekdayIndex = (d: Date) => (d.getDay() + 6) % 7;

const errorMessage = (err: unknown) =>
  (err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message || "Couldn't reach the server";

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
    categoryId: s.categoryId ?? null,
    status: s.status,
    crossStoreStatus: s.crossStoreStatus,
  }));
}

// Every save gives the shifts new ids, so together they identify a saved version of the rota
const versionOf = (shifts: Shift[]) => shifts.map((s) => s.id).sort().join(",");
const idsIn = (version: string) => version.split(",").filter(Boolean);

const shiftCount = (n: number) => `${n} ${n === 1 ? "shift" : "shifts"}`;
const hoursOf = (shifts: LocalShift[]) => shifts.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
const byStart = (a: LocalShift, b: LocalShift) => toHours(a.startTime) - toHours(b.startTime);

// With a role, a shift takes its colour as it does on the calendar: filled, or outlined when additional
function chipLook(s: LocalShift, role: { color: string } | undefined): { className: string; style?: CSSProperties } {
  if (s.crossStoreStatus === "PENDING") return { className: PENDING_CHIP_COLORS };
  if (!role || s.status === "AVAILABLE") return { className: SHIFT_CHIP_COLORS[s.status] };
  if (s.status === "ADDITIONAL") return { className: "bg-white text-fg", style: { borderColor: role.color } };
  return { className: "text-fg", style: { backgroundColor: tintSolid(role.color, 0.16), borderColor: tint(role.color, 0.32) } };
}

function chipDetail(s: LocalShift, role?: JobRole) {
  if (s.crossStoreStatus === "PENDING") return "Awaiting approval";
  const h = formatHours(shiftHours(s.startTime, s.endTime));
  return [role?.name, s.status === "AVAILABLE" ? "Available" : h, s.status === "ADDITIONAL" && "Additional"].filter(Boolean).join(" · ");
}

export function RotaBuilderPage() {
  const qc = useQueryClient();
  const { data: rotas } = useRotas();
  const { data: allEmployees } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const { canEditStoreId, storeOptions, homeStore, sharedStaff, isManager } = usePermissions();
  const isDesktop = useIsDesktop();
  const [selectedRotaId, setSelectedRotaId] = useState<string | null>(null);
  const { data: selectedRota, isLoading: rotaLoading } = useRota(selectedRotaId);
  const createRota = useCreateRota();
  const publishRota = usePublishRota();
  const deleteRota = useDeleteRota();
  const [phoneMenu, setPhoneMenu] = useState(false);
  const { weeksFor } = useRotaLength();
  const syncShifts = useSyncShifts();
  const { has } = useFeatures();
  const { data: roles } = useRoles(isManager);

  const [showNewRota, setShowNewRota] = useState(false);
  const [newRota, setNewRota] = useState<NewRotaForm>({ name: "", startDate: "", locationId: "" });
  const [newRotaError, setNewRotaError] = useState<string | null>(null);
  const [editingShift, setEditingShift] = useState<{ date: string; shift?: LocalShift; userId?: string | null; role?: JobRole } | null>(null);
  const [copyTargetDays, setCopyTargetDays] = useState<string[]>([]);
  const [dragShift, setDragShift] = useState<LocalShift | null>(null);
  // Without roles on their plan, how many people each day needs is set here instead of on the Roles page
  const [showTargets, setShowTargets] = useState(false);
  // A role still needed, being dragged onto someone
  const [dragRole, setDragRole] = useState<JobRole | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const [weekIndex, setWeekIndex] = useState(0);
  const [dayIndex, setDayIndex] = useState(0);
  const [showWarnings, setShowWarnings] = useState(false);
  const [copying, setCopying] = useState(false);

  const [localShifts, setLocalShifts] = useState<LocalShift[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  // The saved version these edits started from
  const [editBase, setEditBase] = useState<{ rotaId: string; version: string } | null>(null);
  // Earlier versions of the draft, newest last, for Undo
  const [history, setHistory] = useState<LocalShift[][]>([]);
  // Drafts save themselves. Why the last save was refused, if it was (kept until the next change or Retry).
  const [saveError, setSaveError] = useState<string | null>(null);
  // Counts changes, so a save only counts as done if nothing changed while it was sent
  const version = useRef(0);
  // Which rota the unsaved changes belong to
  const dirtyRota = useRef<string | null>(null);
  // The save on its way, if any: leaving the rota waits for it, as it gives the shifts new ids
  const saving = useRef<{ rotaId: string; request: Promise<Shift[]> } | null>(null);

  const serverVersion = selectedRota?.shifts ? versionOf(selectedRota.shifts) : null;
  const sameRota = !!selectedRota && editBase?.rotaId === selectedRota.id;
  const editing = hasUnsavedChanges || !!editingShift;

  const loadSavedShifts = useCallback((rotaId: string, shifts: Shift[]) => {
    setLocalShifts(serverShiftsToLocal(shifts));
    setHasUnsavedChanges(false);
    setEditBase({ rotaId, version: versionOf(shifts) });
    setHistory([]);
    setSaveError(null);
  }, []);

  useEffect(() => {
    if (!selectedRota?.shifts) {
      setLocalShifts([]);
      setHasUnsavedChanges(false);
      setEditBase(null);
      setHistory([]);
      return;
    }
    if (sameRota && (editBase?.version === serverVersion || editing)) return;
    loadSavedShifts(selectedRota.id, selectedRota.shifts);
  }, [selectedRota, serverVersion, editBase, sameRota, editing, loadSavedShifts]);

  // Someone else saved this rota while there are edits here. Nothing is saved or replaced until this person chooses.
  const changedElsewhere = hasUnsavedChanges && sameRota && editBase?.version !== serverVersion && !syncShifts.isPending;

  // The draft as it is now, for anything that has been waiting on a question or a download
  const draft = useRef(localShifts);
  draft.current = localShifts;

  // Every change to the draft goes through here, so it can be undone
  const change = (next: LocalShift[]) => {
    setHistory((h) => [...h.slice(-49), draft.current]);
    setLocalShifts(next);
    setHasUnsavedChanges(true);
    version.current++;
    dirtyRota.current = selectedRotaId;
    setSaveError(null);
  };
  const undo = () => {
    if (!history.length) return;
    setLocalShifts(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setHasUnsavedChanges(true);
    version.current++;
    dirtyRota.current = selectedRotaId;
    setSaveError(null);
  };
  // Toasts call the latest undo, not the one from when they were shown
  const undoRef = useRef(undo);
  undoRef.current = undo;
  const undoToast = (message: string) => toast(message, "info", { action: { label: "Undo", onClick: () => undoRef.current() } });

  // Store managers only build rotas for the stores they run
  // Drafts at the store chosen in the sidebar (all of theirs when it's All stores)
  // On All stores, drafts at a store another tab is locked to are left to that tab, so two tabs don't edit one rota
  const { storeId: sharedStore, lockedElsewhere } = useStoreView("rota");
  const { allowsId, lockedHere: tabStoreId } = useTabStores();
  const draftRotas =
    rotas?.filter(
      (r) =>
        r.status === "DRAFT" &&
        canEditStoreId(r.locationId) &&
        (sharedStore ? r.locationId === sharedStore : !(r.locationId && lockedElsewhere.has(r.locationId))),
    ) || [];

  const autoPicked = useRef(false);
  const [publishAfterLoad, setPublishAfterLoad] = useState<string | null>(null);
  // Confirmed, and waiting for the last changes to save
  const [publishing, setPublishing] = useState<string | null>(null);
  // Links from search: ?rota=<id> opens that rota, ?new=1 starts a new one
  const [params, setParams] = useSearchParams();
  const { setStore, setLocalStore } = useStoreView("rota");
  useEffect(() => {
    const id = params.get("rota");
    if (id) {
      if (!rotas) return;
      const target = rotas.find((r) => r.id === id);
      if (target && !allowsId(target.locationId)) {
        // Its store is open in another tab (edited there), or this tab works on another store
        toast(
          tabStoreId ? `This tab works only on its own ${term.store}. Open this rota from another tab.` : `${target.location?.name ?? `That ${term.store}`} is open in another tab. Edit this rota there.`,
          "info",
        );
      } else {
        // A rota at another store shows that store on this screen
        if (target && sharedStore && target.locationId !== sharedStore) setStore(target.locationId);
        autoPicked.current = true;
        setSelectedRotaId(id);
        // From search's "publish": the usual summary and checks once it has loaded
        if (params.get("publish")) setPublishAfterLoad(id);
      }
    }
    // The rotas are needed too, to start after the last one
    const startNew = !!params.get("new") && !!locations && !!rotas;
    if (startNew) openNewRota();
    if (id || startNew) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, locations, rotas]);

  // Open on the draft they're most likely working on: the current or next one, at their home store if they have one
  useEffect(() => {
    // A link to a rota is handled above
    if (!rotas || params.get("rota")) return;
    // Switching store in the sidebar moves to that store's draft
    const keep = selectedRotaId && draftRotas.some((r) => r.id === selectedRotaId);
    // A rota whose store has since been opened in another tab is left to that tab
    const selected = rotas.find((r) => r.id === selectedRotaId);
    const movedAway = !!selected?.locationId && lockedElsewhere.has(selected.locationId);
    if (keep || (autoPicked.current && !sharedStore && selectedRotaId && !movedAway)) return;
    autoPicked.current = true;
    const today = toDateString(new Date());
    const current = draftRotas
      .filter((r) => r.endDate.slice(0, 10) >= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    // Their home store's draft; if that store is open in another tab, the first of the rest
    const homeHere = homeStore && !lockedElsewhere.has(homeStore.id);
    const pick = sharedStore ? current[0] : (current.find((r) => homeHere && r.locationId === homeStore.id) ?? (homeHere ? undefined : current[0]));
    setSelectedRotaId(pick?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotas, sharedStore, lockedElsewhere]);

  // The store's staff, people who also work there, and anyone already on this rota (so no shift is hidden)
  const employees = useMemo(() => {
    if (!allEmployees) return [];
    // Shared staff: employees belong to every site, not one (managers and assistant managers still have theirs)
    const shared = (e: User) => sharedStaff && e.role === "EMPLOYEE" && !e.isAssistantManager;
    const storeId = selectedRota?.locationId;
    if (!storeId) return allEmployees;
    const onRota = new Set(localShifts.map((s) => s.userId));
    return allEmployees
      .filter((e) => shared(e) || e.locationId === storeId || e.workStores?.some((w) => w.locationId === storeId) || onRota.has(e.id))
      .sort((a, b) => Number(!shared(a) && a.locationId !== storeId) - Number(!shared(b) && b.locationId !== storeId));
  }, [allEmployees, selectedRota?.locationId, localShifts, sharedStaff]);

  // By its dates, not the rota itself: that's new after every save, which would jump back to the first week
  const rotaStartDate = selectedRota?.startDate;
  const rotaEndDate = selectedRota?.endDate;
  const days = useMemo(() => {
    if (!rotaStartDate || !rotaEndDate) return [];
    const start = new Date(rotaStartDate);
    const end = new Date(rotaEndDate);
    const result: Date[] = [];
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      result.push(new Date(d));
    }
    return result;
  }, [rotaStartDate, rotaEndDate]);

  // The rota a week at a time
  const weeks = useMemo(() => {
    const out: Date[][] = [];
    for (let i = 0; i < days.length; i += 7) out.push(days.slice(i, i + 7));
    return out;
  }, [days]);

  // Start on the week (and, on phones, the day) that contains today, else the first
  const shownRota = useRef<string | null>(null);
  useEffect(() => {
    if (!days.length || !selectedRotaId) return;
    if (shownRota.current === selectedRotaId) return;
    shownRota.current = selectedRotaId;
    const todayIdx = days.findIndex((d) => toDateString(d) === toDateString(new Date()));
    setDayIndex(Math.max(todayIdx, 0));
    setWeekIndex(todayIdx >= 0 ? Math.floor(todayIdx / 7) : 0);
  }, [days, selectedRotaId]);

  const visibleDays = weeks[weekIndex] ?? [];
  const shiftsOn = (date: string) => localShifts.filter((s) => s.date === date);
  const getShiftsForCell = (employeeId: string, date: string) =>
    localShifts.filter((s) => s.userId === employeeId && s.date === date).sort(byStart);
  const employeeById = useMemo(() => new Map((allEmployees ?? []).map((e) => [e.id, e])), [allEmployees]);
  const peopleOn = (date: string) => new Set(shiftsOn(date).filter((s) => s.userId).map((s) => s.userId)).size;

  // How many people the store wants each weekday
  const store = locations?.find((l) => l.id === selectedRota?.locationId);
  const targets = store?.staffTargets ?? [];
  const targetFor = (d: Date) => targets[weekdayIndex(d)] || 0;

  // Roles are optional, and so are the numbers a store wants of each. With numbers, each day shows what's
  // still missing; without them (or without roles) none of this appears.
  const roleById = useMemo(() => new Map((roles ?? []).map((r) => [r.id, r])), [roles]);
  const roleIdOf = (s: LocalShift) => s.categoryId ?? (s.userId ? employeeById.get(s.userId)?.categoryId : null) ?? null;
  const roleOf = (s: LocalShift) => roleById.get(roleIdOf(s) ?? "");
  // Beside roles, shifts without one are grey; with no roles at all they keep the usual colours
  const noRole = roles?.length ? { color: BESIDE_ROLES_COLOR } : undefined;
  const wanted = (roles ?? []).flatMap((role) => {
    const need = needsAt(role, store?.id);
    return need ? [{ role, need }] : [];
  });
  const roleCover = (day: Date) => {
    const here = shiftsOn(toDateString(day)).filter((s) => !s.location || s.location === store?.name);
    const gaps: Gap[] = [];
    let asked = 0;
    let open = 0;
    for (const { role, need } of wanted) {
      const n = need[weekdayIndex(day)];
      if (!n) continue;
      asked += n;
      const theirs = here.filter((s) => roleIdOf(s) === role.id);
      // An open shift for the role is on its way to being filled, so it isn't asked for twice
      open += Math.min(theirs.filter((s) => !s.userId).length, Math.max(0, n - theirs.filter((s) => s.userId).length));
      if (theirs.length < n) gaps.push({ role, missing: n - theirs.length });
    }
    return { asked, open, gaps, missing: gaps.reduce((t, g) => t + g.missing, 0) };
  };

  // Holidays during the rota, for clash warnings
  const rotaFrom = days.length ? toDateString(days[0]) : undefined;
  const rotaTo = days.length ? toDateString(days[days.length - 1]) : undefined;
  const { data: rotaHolidays } = useApprovedHolidays(rotaFrom, rotaTo, !!rotaFrom);
  // When people said they can't work
  const { data: rotaAvailability } = useTeamAvailability(rotaFrom, rotaTo, !!rotaFrom);
  // What the draft costs, against the store's weekly budget (owners and store managers)
  const { data: cost } = useLabourCost(localShifts, store?.id, !!selectedRotaId);
  const costOn = (ds: string) => cost?.days[ds];
  const weekCost = (dates: string[]) => dates.reduce((p, ds) => p + (cost?.days[ds]?.pence ?? 0), 0);

  // Things to check before publishing: holidays, availability, double bookings and long weeks
  const warnings = useMemo(() => {
    const out: RotaWarning[] = [];
    // By person, as a long rota can hold over a thousand shifts
    const byPerson = new Map<string, LocalShift[]>();
    for (const s of localShifts) {
      if (!s.userId) continue;
      const theirs = byPerson.get(s.userId);
      if (theirs) theirs.push(s);
      else byPerson.set(s.userId, [s]);
    }
    const holidayOf = new Map((rotaHolidays ?? []).map((h) => [`${h.userId}|${h.date.slice(0, 10)}`, h.status]));
    for (const s of localShifts) {
      if (!s.userId) continue;
      const hol = holidayOf.get(`${s.userId}|${s.date}`);
      if (hol === "APPROVED") out.push({ localId: s.localId, userId: s.userId, date: s.date, text: "On holiday" });
      else if (hol === "PENDING") out.push({ localId: s.localId, userId: s.userId, date: s.date, text: "Holiday requested" });
      const other = byPerson.get(s.userId)!.find((o) => o.localId !== s.localId && clashesOnAnyDay(o, s));
      if (other) out.push({ localId: s.localId, userId: s.userId, date: s.date, text: `Overlaps ${other.startTime}–${other.endTime}` });
      const unavailable = availabilityClash(rotaAvailability, s.userId, s.date, s);
      if (unavailable) out.push({ localId: s.localId, userId: s.userId, date: s.date, text: unavailable });
    }
    return out;
  }, [localShifts, rotaHolidays, rotaAvailability]);
  const warningsFor = (localId: string) => warnings.filter((w) => w.localId === localId).map((w) => w.text);
  const longWeeks = useMemo(() => {
    const totals = new Map<string, number>();
    for (const s of localShifts) {
      if (!s.userId) continue;
      const key = `${s.userId}|${toDateString(getMonday(fromDateString(s.date)))}`;
      totals.set(key, (totals.get(key) ?? 0) + shiftHours(s.startTime, s.endTime));
    }
    return [...totals].filter(([, h]) => h > LONG_WEEK_HOURS).map(([key, h]) => ({ userId: key.split("|")[0], monday: key.split("|")[1], hours: h }));
  }, [localShifts]);
  // One entry per person and day, so a double booking isn't listed twice
  const warningList = useMemo(() => {
    const seen = new Set<string>();
    return warnings.filter((w) => {
      const k = `${w.userId}|${w.date}|${w.text.startsWith("Overlaps") ? "overlap" : w.text}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [warnings]);
  const checkCount = warningList.length + longWeeks.length;

  // The most recent earlier rota for the same store, to copy from
  const previousRota = useMemo(() => {
    if (!selectedRota || !rotas) return null;
    return (
      rotas
        .filter((r) => r.id !== selectedRota.id && (r.locationId ?? null) === (selectedRota.locationId ?? null) && r.startDate < selectedRota.startDate)
        .sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null
    );
  }, [rotas, selectedRota]);

  const copyPrevious = async () => {
    if (!selectedRota || !previousRota) return;
    const label = formatRange(previousRota.startDate, previousRota.endDate);
    if (localShifts.length) {
      const ok = await confirmAction({
        title: `Copy ${label}?`,
        body: "Its shifts are added to the ones already on this rota. You can undo it.",
        confirmLabel: "Copy shifts",
        tone: "default",
      });
      if (!ok) return;
    }
    setCopying(true);
    try {
      const prev = await qc.fetchQuery({ queryKey: ["rota", previousRota.id], queryFn: () => rotaApi.getRota(previousRota.id) });
      const prevStart = fromDateString(previousRota.startDate);
      const thisStart = fromDateString(selectedRota.startDate);
      const length = days.length;
      const copied: LocalShift[] = [];
      for (const s of prev.shifts ?? []) {
        const offset = Math.round((fromDateString(s.date).getTime() - prevStart.getTime()) / 86400000);
        if (offset < 0 || offset >= length) continue;
        // Skip people who've left
        if (s.userId && employeeById.get(s.userId)?.active === false) continue;
        copied.push({
          localId: genLocalId(),
          userId: s.userId,
          date: toDateString(addDays(thisStart, offset)),
          startTime: s.startTime,
          endTime: s.endTime,
          location: s.location,
          notes: s.notes,
          categoryId: s.categoryId ?? null,
          status: s.status,
        });
      }
      if (!copied.length) {
        toast(`${label} has no shifts to copy`, "info");
        return;
      }
      change([...draft.current, ...copied]);
      undoToast(`Copied ${shiftCount(copied.length)} from ${label}`);
    } catch {
      toast("Couldn't copy that rota", "error");
    } finally {
      setCopying(false);
    }
  };

  const onCreateRota = () => {
    if (!newRota.startDate) {
      setNewRotaError("Pick the Monday it starts");
      return;
    }
    createRota.mutate(
      {
        name: newRota.name || undefined,
        startDate: newRota.startDate,
        endDate: rotaEnd(newRota.startDate, weeksFor(newRota.locationId)),
        locationId: newRota.locationId || undefined,
      },
      {
        onSuccess: (rota) => {
          setSelectedRotaId(rota.id);
          setShowNewRota(false);
        },
      },
    );
  };

  const openEditor = (date: string, shift?: LocalShift, userId?: string | null, role?: JobRole) => {
    setEditingShift({ date, shift, userId, role });
    setCopyTargetDays([]);
  };

  // When a role usually works: its shift on the same weekday, or its latest one
  const usualTimes = (role: JobRole, date: string) => {
    const theirs = localShifts.filter((s) => roleIdOf(s) === role.id).sort((a, b) => b.date.localeCompare(a.date));
    const same = theirs.find((s) => fromDateString(s.date).getDay() === fromDateString(date).getDay());
    return same ?? theirs[0];
  };

  // A needed role dropped on someone: they get the shift at the role's usual times, or the form opens to set them
  const giveRole = (role: JobRole, userId: string, date: string) => {
    const person = employeeById.get(userId);
    if (rotaHolidays?.some((h) => h.userId === userId && h.date.slice(0, 10) === date && h.status === "APPROVED")) {
      toast(`${person?.firstName ?? "They"} is on holiday that day`, "error");
      return;
    }
    const times = usualTimes(role, date);
    if (!times) return openEditor(date, undefined, userId, role);
    change([
      ...draft.current,
      {
        localId: genLocalId(),
        userId,
        date,
        startTime: times.startTime,
        endTime: times.endTime,
        location: selectedRota?.location?.name ?? null,
        notes: null,
        categoryId: person?.categoryId === role.id ? null : role.id,
        status: "ASSIGNED",
      },
    ]);
    undoToast(`${person?.firstName ?? "They"} added as ${role.name}, ${times.startTime}–${times.endTime}`);
  };

  // Saves the shift, and the same shift on any other days picked under "Also add on"
  const onSaveShift = (data: ShiftValues) => {
    if (!editingShift) return;
    const values = {
      startTime: data.startTime,
      endTime: data.endTime,
      userId: data.userId || null,
      location: data.location || null,
      notes: data.notes || null,
      // Their own role needs no note of it, so it follows them if it changes
      categoryId: data.categoryId && data.categoryId !== employeeById.get(data.userId)?.categoryId ? data.categoryId : null,
      status: data.userId ? data.status : ("AVAILABLE" as const),
    };
    const base = editingShift.shift
      ? localShifts.map((s) => (s.localId === editingShift.shift!.localId ? { ...s, ...values } : s))
      : [...localShifts, { localId: genLocalId(), date: editingShift.date, ...values }];
    change([...base, ...copyTargetDays.map((date) => ({ localId: genLocalId(), date, ...values }))]);
    setCopyTargetDays([]);
    setEditingShift(null);
  };

  const removeShift = (s: LocalShift) => {
    change(localShifts.filter((x) => x.localId !== s.localId));
    setEditingShift(null);
    undoToast("Shift removed");
  };

  const handleDrop = useCallback(
    (targetEmployeeId: string, targetDate: string) => {
      if (!dragShift) return;
      change([
        ...localShifts,
        {
          localId: genLocalId(),
          date: targetDate,
          startTime: dragShift.startTime,
          endTime: dragShift.endTime,
          userId: targetEmployeeId,
          location: dragShift.location,
          notes: dragShift.notes,
          categoryId: dragShift.categoryId,
          status: dragShift.status,
        },
      ]);
      setDragShift(null);
      setDragOverCell(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dragShift, localShifts],
  );

  // Ctrl/⌘+Z undoes the last change while no field or sheet has focus; Ctrl/⌘+S saves now
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [role=dialog]")) return;
      e.preventDefault();
      undoRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const shiftsPayload = () =>
    localShifts.map((s) => ({
      userId: s.userId,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.location,
      notes: s.notes,
      categoryId: s.categoryId,
      status: s.status,
    }));

  const basedOn = () => (editBase?.rotaId === selectedRotaId ? idsIn(editBase!.version) : undefined);

  // Save the draft now (it also saves itself a moment after each change)
  const saveDraft = () => {
    if (!selectedRotaId || dirtyRota.current !== selectedRotaId || syncShifts.isPending || changedElsewhere) return;
    const rotaId = selectedRotaId;
    const sent = version.current;
    const request = syncShifts.mutateAsync(
      { rotaId, shifts: shiftsPayload(), basedOn: basedOn(), quiet: true },
      {
        onSuccess: (saved) => {
          if (latest.current.rotaId !== rotaId) return;
          setEditBase({ rotaId, version: versionOf(saved) });
          setSaveError(null);
          // The server keeps other stores' approvals for visiting staff; show them on our copy
          const pending = new Map(saved.map((s) => [`${s.userId}|${toDateString(new Date(s.date))}|${s.startTime}|${s.endTime}`, s.crossStoreStatus]));
          setLocalShifts((ls) => ls.map((s) => ({ ...s, crossStoreStatus: pending.get(`${s.userId}|${s.date}|${s.startTime}|${s.endTime}`) ?? s.crossStoreStatus })));
          // Changes made while it was saving are saved next
          if (version.current === sent) setHasUnsavedChanges(false);
        },
        onError: (err: unknown) => {
          if (latest.current.rotaId === rotaId) setSaveError(errorMessage(err));
        },
      },
    );
    request.catch(() => {});
    saving.current = { rotaId, request };
  };
  const saveRef = useRef(saveDraft);
  saveRef.current = saveDraft;
  useEffect(() => {
    if (!hasUnsavedChanges || saveError || syncShifts.isPending || changedElsewhere || selectedRota?.status !== "DRAFT") return;
    const t = setTimeout(() => saveRef.current(), 1200);
    return () => clearTimeout(t);
  }, [localShifts, hasUnsavedChanges, saveError, syncShifts.isPending, changedElsewhere, selectedRota?.status]);

  // Switching rota or leaving the page saves what's left first
  const latest = useRef<{ rotaId: string | null; shifts: ReturnType<typeof shiftsPayload>; basedOn?: string[]; dirty: boolean }>({ rotaId: null, shifts: [], dirty: false });
  useEffect(() => {
    latest.current = { rotaId: selectedRotaId, shifts: shiftsPayload(), basedOn: basedOn(), dirty: hasUnsavedChanges && dirtyRota.current === selectedRotaId };
  });
  useEffect(
    () => () => {
      const l = latest.current;
      if (!l.dirty || !l.rotaId) return;
      const rotaId = l.rotaId;
      // A save still on its way gives the shifts new ids, so these changes follow on from that one
      const before = saving.current?.rotaId === rotaId ? saving.current.request.then((saved) => saved.map((s) => s.id), () => l.basedOn) : Promise.resolve(l.basedOn);
      before
        .then((ids) => rotaApi.syncShifts(rotaId, l.shifts, ids))
        .then((saved) => {
          qc.setQueryData<Rota>(["rota", rotaId], (rota) => rota && { ...rota, shifts: saved });
          qc.invalidateQueries({ queryKey: ["rota", rotaId] });
          qc.invalidateQueries({ queryKey: ["rotas"] });
        })
        .catch((err) => toast(`Your last changes to that rota weren't saved: ${errorMessage(err)}`, "error"));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedRotaId],
  );
  // Closing the tab with changes not saved yet asks first
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);

  // A summary of what staff will get, then publish (saving first if needed)
  const handlePublish = async () => {
    if (!selectedRotaId) return;
    const assigned = localShifts.filter((s) => s.userId);
    const people = new Set(assigned.map((s) => s.userId)).size;
    const open = localShifts.length - assigned.length;
    const stillNeeded = days.reduce((n, d) => n + roleCover(d).missing, 0);
    const ok = await confirmAction({
      title: `Publish ${rotaTitle}?`,
      tone: "default",
      confirmLabel: "Publish rota",
      body: (
        <div className="space-y-3">
          <div className="tnum grid grid-cols-3 gap-2">
            {[
              [String(localShifts.length), localShifts.length === 1 ? "shift" : "shifts"],
              [formatHours(hoursOf(assigned)), "hours"],
              [String(people), people === 1 ? "person" : "people"],
            ].map(([n, l]) => (
              <div key={l} className="rounded-xl bg-canvas px-3 py-2.5">
                <div className="text-lg font-semibold text-fg">{n}</div>
                <div className="text-[12px] text-fg-3">{l}</div>
              </div>
            ))}
          </div>
          {(open > 0 || checkCount > 0 || stillNeeded > 0) && (
            <ul className="space-y-1 text-[13px]">
              {open > 0 && <li className="text-fg-2">{open} open {open === 1 ? "shift" : "shifts"} for anyone to pick up</li>}
              {stillNeeded > 0 && <li className="text-warn-ink">{stillNeeded} {stillNeeded === 1 ? "role" : "roles"} still needed</li>}
              {checkCount > 0 && <li className="text-bad">{checkCount} {checkCount === 1 ? "thing" : "things"} to check: holidays, {has("AVAILABILITY") && "availability, "}overlaps or long weeks</li>}
              {cost && cost.totalPence > 0 && (
                // The budget is for a week, so it's compared with as many weeks as the rota covers
                <li className={clsx(cost.budgetPence !== null && cost.totalPence > cost.budgetPence * weeks.length ? "text-bad" : "text-fg-2")}>
                  Labour cost {pounds(cost.totalPence)}
                  {cost.budgetPence !== null && ` of ${pounds(cost.budgetPence * weeks.length)} budget${weeks.length > 1 ? ` for ${weeks.length} weeks` : ""}`}
                  {cost.missingRates > 0 && ` (${cost.missingRates} without a pay rate)`}
                </li>
              )}
            </ul>
          )}
          <p className="text-[13px]">Everyone on it gets a notification.</p>
        </div>
      ),
    });
    if (!ok) return;
    setSaveError(null);
    setPublishing(selectedRotaId);
  };

  // Publish once everything is saved. The draft may have saved itself, or changed elsewhere, while the summary was open.
  useEffect(() => {
    if (!publishing) return;
    if (publishing === selectedRotaId && !saveError && !changedElsewhere && hasUnsavedChanges) {
      if (!syncShifts.isPending) saveRef.current();
      return;
    }
    setPublishing(null);
    if (publishing !== selectedRotaId) return;
    const problem = changedElsewhere ? "someone else has changed this rota" : saveError;
    if (problem) toast(`Not published: ${problem}`, "error");
    else publishRota.mutate(publishing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishing, selectedRotaId, hasUnsavedChanges, saveError, changedElsewhere, syncShifts.isPending]);

  useEffect(() => {
    if (!publishAfterLoad || rotaLoading || selectedRota?.id !== publishAfterLoad || !selectedRota.shifts) return;
    if (!sameRota || editBase?.version !== serverVersion) return;
    setPublishAfterLoad(null);
    if (selectedRota.status === "DRAFT") handlePublish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishAfterLoad, rotaLoading, selectedRota, sameRota, editBase, serverVersion]);

  const handleDeleteRota = async () => {
    const ok = await confirmAction({
      title: "Delete this draft rota?",
      body: `${rotaTitle}${selectedRota?.location ? ` · ${selectedRota.location.name}` : ""}. Its ${shiftCount(localShifts.length)} will be removed. This can't be undone.`,
      confirmLabel: "Delete rota",
    });
    if (!ok) return;
    // Nothing left to save for a rota that's gone
    dirtyRota.current = null;
    setHasUnsavedChanges(false);
    deleteRota.mutate(selectedRotaId!, { onSuccess: () => setSelectedRotaId(null) });
  };

  // New rotas can only be for stores this person runs
  const locationOptions = storeOptions(locations, "id").map((o) => (o.value ? o : { ...o, label: `All ${term.stores}` }));

  // Rotas for a store (the ones made just to hold extra shifts don't count as its rota)
  const rotasAt = (storeId: string) => (rotas ?? []).filter((r) => (r.locationId ?? "") === storeId && r.name !== "Additional Shifts");
  // The first Monday, from next week, that the store has no rota for yet
  const nextStart = (storeId: string) => {
    let start = addDays(getMonday(new Date()), 7);
    for (const r of rotasAt(storeId).sort((a, b) => a.startDate.localeCompare(b.startDate))) {
      const day = toDateString(start);
      if (r.startDate.slice(0, 10) <= day && day <= r.endDate.slice(0, 10)) start = getMonday(addDays(fromDateString(r.endDate.slice(0, 10)), 7));
    }
    return toDateString(start);
  };
  // A rota the new one would double up on
  const newRotaClash = (() => {
    if (!showNewRota || !newRota.startDate) return null;
    const end = rotaEnd(newRota.startDate, weeksFor(newRota.locationId));
    return rotasAt(newRota.locationId).find((r) => r.startDate.slice(0, 10) <= end && newRota.startDate <= r.endDate.slice(0, 10)) ?? null;
  })();

  // Open the form on a store they can use (their home store if they run it) and the next Monday,
  // so a manager never sends a rota without a store, which the server refuses
  const openNewRota = () => {
    const firstStore =
      locationOptions.find((o) => o.value && o.value === (sharedStore ?? homeStore?.id))?.value ??
      locationOptions.find((o) => o.value)?.value ??
      locationOptions[0]?.value ??
      "";
    setNewRota({ name: "", startDate: nextStart(firstStore), locationId: firstStore });
    setNewRotaError(null);
    setShowNewRota(true);
  };

  const isDraft = selectedRota?.status === "DRAFT";
  const editable = !!selectedRota && isDraft && !rotaLoading;
  const visiting = (emp: User) =>
    !!selectedRota?.locationId && !(sharedStaff && emp.role === "EMPLOYEE" && !emp.isAssistantManager) && emp.locationId !== selectedRota.locationId;
  const rotaTitle = selectedRota ? formatRange(selectedRota.startDate, selectedRota.endDate) : "Rota builder";
  const busy = syncShifts.isPending || publishRota.isPending || !!publishing;
  const keepMyEdits = () => {
    if (!selectedRota || serverVersion === null) return;
    setEditBase({ rotaId: selectedRota.id, version: serverVersion });
    setSaveError(null);
  };

  const saveActions = editable && (
    <>
      <Button variant="ghost" onClick={undo} disabled={!history.length} title="Undo (Ctrl+Z)" aria-label="Undo">
        <Undo2 className="h-4 w-4" /> Undo
      </Button>
      {saveError && !changedElsewhere && (
        <Button variant="secondary" onClick={() => setSaveError(null)} title={saveError}>
          <RotateCcw className="h-4 w-4" /> Retry saving
        </Button>
      )}
      <Button onClick={handlePublish} disabled={busy || changedElsewhere} loading={publishRota.isPending || !!publishing}>
        <Send className="h-4 w-4" /> Publish rota
      </Button>
    </>
  );

  const statusPill = selectedRota &&
    (isDraft ? (
      changedElsewhere ? (
        // Phones have no room for it beside the rota picker, and the bar at the bottom says it there
        <span className="hidden items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-medium text-warn-ink sm:inline-flex">
          <AlertTriangle className="h-3 w-3" />
          Draft · changed elsewhere
        </span>
      ) : saveError ? (
        <span title={saveError} className="inline-flex items-center gap-1.5 rounded-full bg-bad-soft px-2.5 py-0.5 text-xs font-medium text-bad">
          <AlertTriangle className="h-3 w-3" />
          Draft · not saved
        </span>
      ) : hasUnsavedChanges ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-fg-2">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-fg-3" />
          Draft · saving…
        </span>
      ) : (
        <Badge variant="gray">Draft · saved</Badge>
      )
    ) : (
      <Badge variant="green">Published</Badge>
    ));

  const weekLabel = (w: Date[], i: number) =>
    w.length ? `Week ${i + 1} · ${w[0].getDate()}–${formatShortDate(w[w.length - 1])}` : `Week ${i + 1}`;

  // Jump to a warning's shift: its week, and open it
  const openWarning = (w: { localId: string; date: string }) => {
    const idx = days.findIndex((d) => toDateString(d) === w.date);
    if (idx >= 0) {
      setWeekIndex(Math.floor(idx / 7));
      setDayIndex(idx);
    }
    const s = localShifts.find((x) => x.localId === w.localId);
    if (s) openEditor(s.date, s);
  };
  const personName = (id: string) => {
    const e = employeeById.get(id);
    return e ? `${e.firstName} ${e.lastName}` : "Someone";
  };
  const weekGaps = visibleDays.map(roleCover);
  const openOn = (day: Date) => shiftsOn(toDateString(day)).filter((s) => !s.userId).sort(byStart);
  const someoneDoes = (role: JobRole) => employees.some((e) => canDo(e, role.id));
  const shortDay = (ds: string) => fromDateString(ds).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  return (
    <>
      <TopBar
        eyebrow={selectedRota ? "Rota builder" : undefined}
        title={rotaTitle}
        actions={isDesktop ? saveActions : undefined}
        phoneRight={
          <BarButton label="Rota options" onClick={() => setPhoneMenu(true)}>
            <Ellipsis />
          </BarButton>
        }
      />
      {/* On phones the rota's actions are in "…", leaving the pickers the whole row */}
      <ActionSheet
        open={phoneMenu}
        onClose={() => setPhoneMenu(false)}
        title={selectedRota ? rotaTitle : undefined}
        items={[
          { label: "Copy last rota", icon: Copy, onSelect: copyPrevious, hidden: !(editable && previousRota), disabled: copying },
          { label: "New rota", icon: Plus, onSelect: openNewRota },
          { label: "Delete rota", icon: Trash2, onSelect: handleDeleteRota, danger: true, hidden: !editable },
        ]}
      />

      <div className="flex max-w-[1600px] flex-col gap-4 px-4 pb-32 pt-3 md:px-8 md:pb-10 md:pt-0">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 max-md:w-full max-md:flex-nowrap">
            <StorePicker screen="rota" />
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
            {/* Phones show whether a draft is saved in the bar at the bottom */}
            {(isDesktop || !isDraft) && statusPill}
          </div>
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            {editable && previousRota && (
              <Button variant="secondary" onClick={copyPrevious} loading={copying} title={`Copy the shifts from ${formatRange(previousRota.startDate, previousRota.endDate)}`}>
                {!copying && <Copy className="h-4 w-4" />} Copy last rota
              </Button>
            )}
            {editable && (
              <Button variant="secondary" onClick={handleDeleteRota} aria-label="Delete rota" title="Delete rota" className="w-[38px] px-0 hover:border-bad-line hover:bg-bad-soft hover:text-bad">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <Button variant="secondary" onClick={openNewRota}>
              <Plus className="h-4 w-4" /> New rota
            </Button>
          </div>
        </div>

        {editable && isDesktop && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {weeks.length === 1 && <span className="tnum text-[13px] font-semibold">{weekLabel(weeks[0], 0)}</span>}
            {weeks.length > 4 && (
              // Too many to lay side by side
              <div className="flex items-center gap-1">
                <Button variant="ghost" aria-label="Previous week" disabled={weekIndex === 0} onClick={() => setWeekIndex(weekIndex - 1)} className="w-9 px-0">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <div className="relative">
                  <select
                    aria-label="Week"
                    value={String(weekIndex)}
                    onChange={(e) => setWeekIndex(Number(e.target.value))}
                    className={clsx(compactFieldClass, "tnum h-[38px] cursor-pointer appearance-none pr-9 text-sm font-medium")}
                  >
                    {weeks.map((w, i) => (
                      <option key={i} value={i}>{weekLabel(w, i)}</option>
                    ))}
                  </select>
                  <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
                </div>
                <Button variant="ghost" aria-label="Next week" disabled={weekIndex >= weeks.length - 1} onClick={() => setWeekIndex(weekIndex + 1)} className="w-9 px-0">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
            {weeks.length > 1 && weeks.length <= 4 && <Segmented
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
            />}
            <div className="flex flex-wrap items-center gap-4 text-xs text-fg-2">
              {has("ROLES") ? (
                <Link
                  to="/manager/roles"
                  // Opens on this rota's store, ready to set its numbers
                  onClick={() => store && setLocalStore("roles", store.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium text-iris hover:bg-iris-soft"
                >
                  <Tags className="h-3.5 w-3.5" /> Roles and daily numbers
                </Link>
              ) : (
                store &&
                canEditStoreId(store.id) && (
                  <button type="button" onClick={() => setShowTargets(true)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium text-iris hover:bg-iris-soft">
                    <Target className="h-3.5 w-3.5" /> Staffing targets
                  </button>
                )
              )}
              {roles?.map((r) => (
                <span key={r.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />{r.name}</span>
              ))}
              <span className="inline-flex items-center gap-1.5">{noRole ? <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: noRole.color }} /> : <span className="h-3 w-3 rounded bg-iris-tint" />}{noRole ? "No role" : "Assigned"}</span>
              <span className="inline-flex items-center gap-1.5"><span className={clsx("h-3 w-3 rounded", noRole ? "border-[1.5px] border-fg-3 bg-white" : "bg-[#ddf3e9]")} />Additional</span>
              <span className="inline-flex items-center gap-1.5"><span className="hatch-open h-3 w-3 rounded border border-line" />Available</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-dashed border-warn-line bg-warn-soft" />Awaiting approval</span>
            </div>
          </div>
        )}

        {editable && changedElsewhere && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-warn-line bg-warn-soft px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 basis-64 text-[13px] text-warn-ink">
              <p className="font-semibold">Someone else has changed this rota</p>
              <p className="mt-0.5">Your latest changes are still here but not saved. If you keep them, they replace the other version.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => loadSavedShifts(selectedRota.id, selectedRota.shifts ?? [])}>
                Discard mine
              </Button>
              <Button size="sm" onClick={keepMyEdits}>
                Keep my edits
              </Button>
            </div>
          </div>
        )}

        {editable && saveError && !changedElsewhere && (
          <div role="alert" className="flex items-start gap-3 rounded-card border border-bad-line bg-bad-soft px-4 py-3 text-[13px] text-bad sm:px-5">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Your latest changes aren't saved yet</div>
              <div className="mt-0.5">{saveError} They're kept here and save as soon as it's fixed.</div>
            </div>
            <button type="button" onClick={() => setSaveError(null)} className="flex-shrink-0 rounded-md px-2 py-1 font-semibold hover:bg-white/60">
              Retry
            </button>
          </div>
        )}

        {editable && checkCount > 0 && (
          <div className="overflow-hidden rounded-card border border-bad-line bg-white shadow-card">
            <button
              type="button"
              onClick={() => setShowWarnings((v) => !v)}
              aria-expanded={showWarnings}
              className="flex w-full items-center gap-3 px-4 py-3 text-left sm:px-5"
            >
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-bad-soft text-bad">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {checkCount} {checkCount === 1 ? "thing" : "things"} to check before publishing
                </span>
                <span className="block truncate text-[13px] text-fg-3">Holidays, {has("AVAILABILITY") && "availability, "}overlapping shifts and weeks over {LONG_WEEK_HOURS}h</span>
              </span>
              <ChevronDown className={clsx("h-4 w-4 flex-shrink-0 text-fg-3 transition-transform", showWarnings && "rotate-180")} />
            </button>
            {showWarnings && (
              <ul className="tnum divide-y divide-line-soft border-t border-line-soft">
                {warningList.map((w) => (
                  <li key={`${w.localId}-${w.text}`}>
                    <button type="button" onClick={() => openWarning(w)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[13px] hover:bg-canvas sm:px-5">
                      <span className="w-28 flex-shrink-0 text-fg-3">{shortDay(w.date)}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{personName(w.userId)}</span>
                      <span className="flex-shrink-0 text-bad">{w.text}</span>
                    </button>
                  </li>
                ))}
                {longWeeks.map((l) => (
                  <li key={`${l.userId}-${l.monday}`} className="flex items-center gap-3 px-4 py-2.5 text-[13px] sm:px-5">
                    <span className="w-28 flex-shrink-0 text-fg-3">Week of {fromDateString(l.monday).getDate()} {fromDateString(l.monday).toLocaleDateString("en-GB", { month: "short" })}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{personName(l.userId)}</span>
                    <span className="flex-shrink-0 text-bad">{formatHours(l.hours)} in the week</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {!selectedRotaId ? (
          <div className="rounded-card border border-line bg-white shadow-card">
            <EmptyState
              icon={CalendarPlus}
              title="Select or create a rota"
              description="Choose a draft rota to edit, or start a new one."
              action={
                <Button onClick={openNewRota}>
                  <Plus className="h-4 w-4" /> New rota
                </Button>
              }
            />
          </div>
        ) : rotaLoading ? (
          <div className="rounded-card border border-line bg-white shadow-card"><GridSkeleton rows={6} cols={8} /></div>
        ) : selectedRota && selectedRota.status === "PUBLISHED" ? (
          <div className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-white px-5 py-4 shadow-card">
            <Badge variant="green">Published</Badge>
            <p className="min-w-0 flex-1 basis-64 text-sm text-fg-2">Your team can see this rota. To change a shift now, open it in the calendar.</p>
            <Link to={`/calendar?view=week&date=${selectedRota.startDate.slice(0, 10)}`} className={buttonClass("secondary")}>
              Open in calendar
            </Link>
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
                    const cover = roleCover(day);
                    return (
                      <div key={ds} className={clsx("tnum border-l border-line-soft px-2.5 py-3", weekend && "bg-gray-50")}>
                        <div className={clsx("text-xs", today ? "font-semibold text-iris" : "text-fg-3")}>
                          {day.toLocaleDateString("en-GB", { weekday: "short" })}{today && " · Today"}
                        </div>
                        <div className="text-base font-semibold tracking-[-0.01em]">{day.getDate()}</div>
                        <div className="mt-0.5 text-xs text-fg-3">
                          <span className={clsx(targetFor(day) > 0 && peopleOn(ds) < targetFor(day) && "font-semibold text-bad")} title={targetFor(day) ? `Target: ${targetFor(day)} people` : undefined}>
                            {peopleOn(ds)}
                            {targetFor(day) > 0 && `/${targetFor(day)}`} on
                          </span>{" "}
                          · {formatHours(hoursOf(onDay.filter((s) => s.userId)))}
                        </div>
                        {!!costOn(ds)?.pence && <div className="text-xs text-fg-3">{pounds(costOn(ds)!.pence)}</div>}
                        {cover.asked > 0 && (
                          <div className={clsx("text-xs font-medium", cover.missing ? "text-warn-ink" : cover.open ? "text-fg-2" : "text-ok-ink")}>
                            {cover.missing ? `${cover.missing} missing` : cover.open ? `${cover.open} open` : "All covered"}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div className="flex items-end justify-end pb-3 pr-4 text-xs text-fg-3">Hours</div>
                </div>

                {weekGaps.some((c) => c.missing > 0) && (
                  <div className="grid border-b border-line bg-warn-soft/50" style={{ gridTemplateColumns: "200px repeat(7, minmax(100px, 1fr)) 72px" }}>
                    <div className="flex flex-col justify-center px-4 py-2.5">
                      <span className="text-sm font-semibold">Still needed</span>
                      <span className="text-xs text-fg-2">Drag onto someone, or click</span>
                    </div>
                    {visibleDays.map((day, i) => (
                      <div key={toDateString(day)} className="flex flex-col justify-center gap-1 border-l border-line-soft p-1.5">
                        {weekGaps[i].gaps.map(({ role, missing }) => (
                          <button
                            key={role.id}
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = "copy";
                              e.dataTransfer.setData("text/plain", role.name);
                              setDragRole(role);
                            }}
                            onDragEnd={() => {
                              setDragRole(null);
                              setDragOverCell(null);
                            }}
                            onClick={() => openEditor(toDateString(day), undefined, null, role)}
                            aria-label={`${missing} ${role.name} still needed on ${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}. Add a shift`}
                            className="flex min-h-[32px] w-full cursor-grab items-center gap-1.5 rounded-lg border border-dashed bg-white px-2 text-left text-[12.5px] font-medium hover:bg-canvas active:cursor-grabbing"
                            style={{ borderColor: role.color }}
                          >
                            <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: role.color }} />
                            <span className="min-w-0 flex-1 truncate">{role.name}</span>
                            {missing > 1 && <span className="tnum flex-shrink-0 text-fg-2">×{missing}</span>}
                          </button>
                        ))}
                      </div>
                    ))}
                    <div />
                  </div>
                )}

                {visibleDays.some((d) => openOn(d).length > 0) && (
                  <div className="grid border-b border-line" style={{ gridTemplateColumns: "200px repeat(7, minmax(100px, 1fr)) 72px" }}>
                    <div className="flex flex-col justify-center px-4 py-2.5">
                      <span className="text-sm font-semibold">Open shifts</span>
                      <span className="text-xs text-fg-3">For anyone to pick up</span>
                    </div>
                    {visibleDays.map((day) => (
                      <div key={toDateString(day)} className="flex flex-col justify-center gap-1 border-l border-line-soft p-1.5">
                        {openOn(day).map((s) => {
                          const role = roleOf(s);
                          return (
                            <button
                              key={s.localId}
                              type="button"
                              onClick={() => openEditor(s.date, s)}
                              aria-label={`Open shift, ${s.startTime} to ${s.endTime}${role ? `, ${role.name}` : ""}. Edit shift`}
                              className={clsx("tnum w-full rounded-lg border px-2 py-1.5 text-left hover:brightness-[0.97]", SHIFT_CHIP_COLORS.AVAILABLE)}
                            >
                              <span className="block text-[12.5px] font-semibold leading-4">{s.startTime} – {s.endTime}</span>
                              <span className="flex items-center gap-1.5 text-[11.5px] leading-[15px]">
                                {role && <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: role.color }} />}
                                <span className="truncate">{role?.name ?? "Open"}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                    <div />
                  </div>
                )}

                {employees.map((emp) => {
                  // While a role is dragged, the people who do it stand out
                  const faded = !!dragRole && someoneDoes(dragRole) && !canDo(emp, dragRole.id);
                  const ownRole = roleById.get(emp.categoryId ?? "");
                  const weekShifts = visibleDays.flatMap((d) => getShiftsForCell(emp.id, toDateString(d)));
                  return (
                    <div key={emp.id} className={clsx("grid border-b border-line-soft transition-opacity", faded && "opacity-40")} style={{ gridTemplateColumns: "200px repeat(7, minmax(100px, 1fr)) 72px" }}>
                      <div className="flex min-w-0 items-center gap-2.5 px-4 py-2">
                        {/* With roles, colour on the rota means the role, so initials stay neutral */}
                        <Avatar userId={emp.id} firstName={emp.firstName} lastName={emp.lastName} className={clsx(roles?.length && "!bg-line-soft !text-fg-2")} />
                        <div className="min-w-0">
                          <PersonLink userId={emp.id} className="block truncate text-sm font-medium">
                            {emp.firstName} {emp.lastName}
                          </PersonLink>
                          {(ownRole || emp.location) && (
                            <div className={clsx("truncate text-xs", visiting(emp) && emp.location ? "text-iris" : "text-fg-3")}>
                              {[ownRole?.name, emp.location && (visiting(emp) ? `Visiting · ${emp.location.name}` : !ownRole && emp.location.name)].filter(Boolean).join(" · ")}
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
                              if (dragRole) {
                                giveRole(dragRole, emp.id, dateStr);
                                setDragRole(null);
                                setDragOverCell(null);
                              } else handleDrop(emp.id, dateStr);
                            }}
                          >
                            {shifts.map((s) => {
                              const issues = warningsFor(s.localId);
                              const role = roleOf(s);
                              const look = chipLook(s, role ?? noRole);
                              return (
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
                                  "tnum relative w-full cursor-grab rounded-lg border px-2 py-1.5 text-left transition-[filter] hover:brightness-[0.97] active:cursor-grabbing",
                                  look.className,
                                  issues.length > 0 && "outline outline-[1.5px] outline-offset-[-1.5px] outline-bad",
                                  editingShift?.shift?.localId === s.localId && "ring-2 ring-iris ring-offset-2",
                                )}
                                style={look.style}
                                title={issues.length ? issues.join(" · ") : s.crossStoreStatus === "PENDING" ? `Waiting for their home ${term.store} manager to approve` : s.notes || undefined}
                                aria-label={`${emp.firstName} ${emp.lastName}, ${s.startTime} to ${s.endTime}${role ? `, ${role.name}` : ""}${issues.length ? `. ${issues.join(", ")}` : ""}. Edit shift`}
                              >
                                <span className="block text-[12.5px] font-semibold leading-4">{s.startTime} – {s.endTime}</span>
                                <span className={clsx("flex items-center gap-1 truncate text-[11.5px] leading-[15px]", issues.length && "font-medium text-bad")}>
                                  {issues.length > 0 && <AlertTriangle className="h-3 w-3 flex-shrink-0" aria-hidden="true" />}
                                  <span className="truncate">{issues[0] ?? chipDetail(s, role)}</span>
                                </span>
                              </button>
                              );
                            })}
                            {/* Empty days show "Add" on hover; days with a shift get a small + in the corner */}
                            <button
                              onClick={() => openEditor(dateStr, undefined, emp.id)}
                              aria-label={`Add shift for ${emp.firstName} on ${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}`}
                              className={clsx(
                                "items-center justify-center gap-1 border-line-strong text-fg-2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100",
                                // Touch screens have no hover: empty days always show "Add"; the small + on busy days stays hidden
                                shifts.length
                                  ? "absolute right-1 top-1 z-[1] flex h-6 w-6 rounded-full border bg-white shadow-card hover:text-fg"
                                  : "flex h-11 w-full rounded-lg border border-dashed text-[12.5px] font-medium hover:bg-white [@media(hover:none)]:opacity-100",
                              )}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {!shifts.length && "Add"}
                            </button>
                          </div>
                        );
                      })}
                      <div
                        className={clsx("tnum flex items-center justify-end pr-4 text-sm font-semibold", hoursOf(weekShifts) > LONG_WEEK_HOURS && "text-bad")}
                        title={hoursOf(weekShifts) > LONG_WEEK_HOURS ? `Over ${LONG_WEEK_HOURS}h this week` : undefined}
                      >
                        {formatHours(hoursOf(weekShifts))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="tnum flex flex-wrap justify-between gap-3 px-4 py-3 text-[13px] text-fg-3">
              <span>Drag a shift onto another day to copy it · click to edit · Ctrl+Z to undo · changes save themselves</span>
              <span>
                {weeks.length > 1 ? `Week ${weekIndex + 1}: ` : ""}
                <strong className="font-semibold text-fg">
                  {shiftCount(visibleDays.reduce((n, d) => n + shiftsOn(toDateString(d)).length, 0))} ·{" "}
                  {formatHours(hoursOf(visibleDays.flatMap((d) => shiftsOn(toDateString(d)).filter((s) => s.userId))))}
                </strong>
                {cost && (cost.totalPence > 0 || cost.missingRates > 0) && (() => {
                  const spend = weekCost(visibleDays.map(toDateString));
                  const over = cost.budgetPence !== null && spend > cost.budgetPence;
                  return (
                    <span
                      className={clsx(over && "font-semibold text-bad")}
                      title={cost.missingRates ? `${cost.missingRates} ${cost.missingRates === 1 ? "person has" : "people have"} no pay rate, so the cost is low. Owners set rates on Employees.` : undefined}
                    >
                      {" "}· {pounds(spend)}
                      {cost.budgetPence !== null && ` of ${pounds(cost.budgetPence)} budget`}
                      {cost.missingRates > 0 && " *"}
                    </span>
                  );
                })()}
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
            targetFor={targetFor}
            warningsFor={warningsFor}
            roleOf={roleOf}
            noRole={noRole}
            roleCover={roleCover}
            onNeed={(date, role) => openEditor(date, undefined, null, role)}
          />
        )}
      </div>

      {/* Phones: save and publish stay in reach above the tab bar */}
      {editable && !isDesktop && (
        <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+76px)] app-tabs:bottom-[calc(var(--app-tabbar,83px)+24px)] z-40 flex items-center gap-2 rounded-card bg-ink py-2 pl-4 pr-2 text-white shadow-float">
          <span className="flex flex-1 items-center gap-2 text-[13px] font-medium">
            <span className={clsx("h-[7px] w-[7px] rounded-full", changedElsewhere || saveError ? "bg-bad" : hasUnsavedChanges ? "animate-pulse bg-warn-light" : "bg-ok-bright")} />
            {changedElsewhere ? "Changed elsewhere" : saveError ? "Not saved" : hasUnsavedChanges ? "Saving…" : "All changes saved"}
          </span>
          <button
            onClick={undo}
            disabled={!history.length}
            aria-label="Undo"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-ink-2 disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          {saveError && !changedElsewhere && (
            <button onClick={() => setSaveError(null)} className="h-9 rounded-[10px] bg-ink-2 px-3.5 text-[13px] font-medium">
              Retry
            </button>
          )}
          <button onClick={handlePublish} disabled={busy || changedElsewhere} className="h-9 rounded-[10px] bg-iris px-3.5 text-[13px] font-semibold disabled:opacity-50">
            Publish
          </button>
        </div>
      )}

      <Modal
        open={showNewRota}
        onClose={() => setShowNewRota(false)}
        title="New rota"
        description="Rotas start on a Monday and cover whole weeks"
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={() => setShowNewRota(false)}>Cancel</Button>
            <Button type="submit" form="new-rota-form" loading={createRota.isPending}>Create rota</Button>
          </div>
        }
      >
        <form
          id="new-rota-form"
          onSubmit={(e) => {
            e.preventDefault();
            onCreateRota();
          }}
          className="flex flex-col gap-4"
        >
          <Select
            id="locationId"
            label={term.Store}
            options={locationOptions}
            value={newRota.locationId}
            onChange={(e) => {
              const locationId = e.target.value;
              // Another store has its own next free weeks (and length, from Settings)
              setNewRota((r) => ({ ...r, locationId, startDate: nextStart(locationId) }));
            }}
          />
          <DateField
            label="Starts on"
            value={newRota.startDate}
            onChange={(d) => {
              setNewRota((r) => ({ ...r, startDate: d }));
              setNewRotaError(null);
            }}
            isDisabled={(d) => d.getDay() !== 1}
            error={newRotaError ?? undefined}
            hint={newRota.startDate ? `Runs to ${formatShortDate(rotaEnd(newRota.startDate, weeksFor(newRota.locationId)))} (${weeksLabel(weeksFor(newRota.locationId))})` : "Mondays only"}
          />
          <Input
            id="rotaName"
            label="Name (optional)"
            placeholder="e.g. Christmas"
            value={newRota.name}
            onChange={(e) => setNewRota((r) => ({ ...r, name: e.target.value }))}
          />
          {newRotaClash && (
            <div role="status" className="rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn-ink">
              There's already a {newRotaClash.status === "DRAFT" ? "draft" : "published"} rota for {formatRange(newRotaClash.startDate, newRotaClash.endDate)}, so some days would be on both.
              {newRotaClash.status === "DRAFT" && (
                <button
                  type="button"
                  className="ml-1 font-semibold underline underline-offset-2"
                  onClick={() => {
                    setSelectedRotaId(newRotaClash.id);
                    setShowNewRota(false);
                  }}
                >
                  Open that draft
                </button>
              )}
            </div>
          )}
          <p className="-mt-1 text-[13px] text-fg-3">With {term.aStore} picked, only people who work there are shown.</p>
        </form>
      </Modal>

      <Modal
        open={showTargets && !!store}
        onClose={() => setShowTargets(false)}
        title="Staffing targets"
        description={store ? `People wanted each day at ${store.name}. Changes save themselves.` : undefined}
        footer={
          <Button className="ml-auto" type="button" onClick={() => setShowTargets(false)}>
            Done
          </Button>
        }
      >
        {store && <PeopleEachDay key={store.id} store={store} bare />}
        <p className="mt-3 text-[13px] text-fg-3">Days below their target show in red on the rota. Leave a day at 0 for no target.</p>
      </Modal>

      <ShiftSheet
        open={!!editingShift}
        onClose={() => setEditingShift(null)}
        title={editingShift?.shift ? "Edit shift" : editingShift?.role ? `Add ${editingShift.role.name} shift` : "Add shift"}
        statusChoice
        noneLabel="Open shift"
        people={employees}
        stores={storeOptions(locations)}
        roles={roles}
        localRotaId={selectedRotaId}
        localShifts={
          editingShift
            ? localShifts.filter((s) => s.date === editingShift.date).map((s) => ({ key: s.localId, userId: s.userId, startTime: s.startTime, endTime: s.endTime }))
            : undefined
        }
        selfKey={editingShift?.shift?.localId}
        initial={
          editingShift?.shift
            ? {
                date: editingShift.date,
                startTime: editingShift.shift.startTime,
                endTime: editingShift.shift.endTime,
                userId: editingShift.shift.userId || "",
                location: editingShift.shift.location || "",
                notes: editingShift.shift.notes || "",
                categoryId: editingShift.shift.categoryId || "",
                status: editingShift.shift.status,
              }
            : {
                date: editingShift?.date ?? "",
                startTime: (editingShift?.role && usualTimes(editingShift.role, editingShift.date)?.startTime) || "09:00",
                endTime: (editingShift?.role && usualTimes(editingShift.role, editingShift.date)?.endTime) || "17:00",
                userId: editingShift?.userId ?? "",
                location: selectedRota?.location?.name || "",
                notes: "",
                categoryId: editingShift?.role?.id ?? "",
                // For a needed role the first thing is who, so it isn't an open shift yet
                status: editingShift?.userId || editingShift?.role ? "ASSIGNED" : "AVAILABLE",
              }
        }
        onSubmit={onSaveShift}
        submitLabel={() => (copyTargetDays.length ? `Save · ${copyTargetDays.length + 1} days` : "Save")}
        onDelete={editingShift?.shift ? () => removeShift(editingShift.shift!) : undefined}
        extra={
          days.length > 1 &&
          editingShift && (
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
          )
        }
      />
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
  targetFor: (d: Date) => number;
  warningsFor: (localId: string) => string[];
  roleOf: (s: LocalShift) => JobRole | undefined;
  // The colour for shifts without a role, where there are roles
  noRole?: { color: string };
  roleCover: (d: Date) => { asked: number; open: number; gaps: Gap[]; missing: number };
  onNeed: (date: string, role: JobRole) => void;
}

// Phone layout for the rota: pick a day, see who's on grouped by part of the day, tap to edit
function MobileDayView({ days, weeks, dayIndex, setDayIndex, shiftsOn, employeeById, weekLabel, onAdd, onEdit, targetFor, warningsFor, roleOf, noRole, roleCover, onNeed }: MobileDayViewProps) {
  const day = days[dayIndex];
  if (!day) return null;
  const weekIdx = Math.floor(dayIndex / 7);
  const week = weeks[weekIdx] ?? [];
  const dateStr = toDateString(day);
  const shifts = [...shiftsOn(dateStr)].sort(byStart);
  const people = new Set(shifts.filter((s) => s.userId).map((s) => s.userId)).size;
  // The mini bars cover the day's own hours, not a fixed 6–23
  const { lo, hi } = fitHours(shifts.map((s) => ({ start: toHours(s.startTime), end: toHours(s.startTime) + shiftHours(s.startTime, s.endTime) })));
  const target = targetFor(day);
  const cover = roleCover(day);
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
            const short = targetFor(d) > 0 && count < targetFor(d);
            const missing = roleCover(d).missing;
            return (
              <button
                key={d.toISOString()}
                onClick={() => setDayIndex(idx)}
                aria-pressed={selected}
                aria-label={`${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}, ${count} people${missing ? `, ${missing} still needed` : ""}`}
                className={clsx(
                  "flex h-16 flex-col items-center justify-center rounded-xl border",
                  selected ? "border-ink bg-ink text-white" : "border-line bg-white text-fg",
                )}
              >
                <span className="text-[11px] font-medium opacity-70">{d.toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
                <span className="text-base font-semibold leading-5">{d.getDate()}</span>
                {missing > 0 ? (
                  <span className={clsx("text-[11px] font-semibold", selected ? "text-warn-light" : "text-warn-ink")}>{missing} short</span>
                ) : (
                <span className={clsx("text-[11px]", short ? (selected ? "font-semibold text-[#ffb4a8]" : "font-semibold text-bad") : "opacity-70")}>
                  {count}
                  {targetFor(d) > 0 ? `/${targetFor(d)}` : ""} on
                </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">{day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}</h2>
          <p className="tnum text-[13px] text-fg-3">
            <span className={clsx(target > 0 && people < target && "font-semibold text-bad")}>
              {people}
              {target > 0 ? ` of ${target}` : ""} {people === 1 && !target ? "person" : "people"}
            </span>{" "}
            · {formatHours(hoursOf(shifts.filter((s) => s.userId)))}
          </p>
        </div>
        <button onClick={() => onAdd(dateStr)} className="inline-flex h-[38px] items-center gap-1.5 rounded-[11px] bg-iris-soft px-3.5 text-sm font-semibold text-iris-ink">
          <Plus className="h-4 w-4" strokeWidth={2.4} /> Add shift
        </button>
      </div>

      {cover.missing > 0 && (
        <section>
          <h3 className="px-1 pb-1.5 text-[13px] font-medium text-fg-2">Still needed</h3>
          <div className="flex flex-col gap-2">
            {cover.gaps.map(({ role, missing }) => (
              <button
                key={role.id}
                type="button"
                onClick={() => onNeed(dateStr, role)}
                className="flex min-h-[52px] items-center gap-2.5 rounded-card border-[1.5px] border-dashed bg-white px-4 text-left active:bg-line-soft"
                style={{ borderColor: role.color }}
              >
                <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: role.color }} />
                <span className="min-w-0 flex-1 truncate text-[16px]">
                  {role.name}
                  {missing > 1 && <span className="tnum text-fg-3"> ×{missing}</span>}
                </span>
                <span className="text-[15px] font-medium text-iris">Choose</span>
              </button>
            ))}
          </div>
        </section>
      )}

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
                const issues = warningsFor(s.localId);
                const role = roleOf(s);
                return (
                  <button
                    key={s.localId}
                    onClick={() => onEdit(dateStr, s)}
                    className="flex w-full items-center gap-3 border-b border-line-soft px-3.5 py-2.5 text-left last:border-b-0"
                  >
                    <Avatar userId={emp?.id} firstName={emp?.firstName ?? "Open"} lastName={emp?.lastName ?? ""} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{emp ? `${emp.firstName} ${emp.lastName}` : "Open shift"}</span>
                      <span className={clsx("tnum block text-[13px]", issues.length ? "font-medium text-bad" : "text-fg-3")}>
                        {s.startTime} – {s.endTime} · {issues[0] ?? chipDetail(s, role)}
                      </span>
                    </span>
                    <span className="relative h-2 w-24 flex-shrink-0 rounded-full bg-line-soft">
                      <span
                        className={clsx(
                          "absolute inset-y-0 rounded-full",
                          s.crossStoreStatus === "PENDING" ? "bg-warn-line" : s.status === "ADDITIONAL" ? "bg-ok" : s.status === "AVAILABLE" ? "bg-line-strong" : "bg-iris",
                        )}
                        style={{ ...(noRole && s.userId && s.crossStoreStatus !== "PENDING" ? { backgroundColor: (role ?? noRole).color } : {}), left: `${((start - lo) / (hi - lo)) * 100}%`, width: `${(Math.min(len, hi - start) / (hi - lo)) * 100}%` }}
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
