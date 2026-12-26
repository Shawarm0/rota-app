import { roleOfShift } from "../lib/roles";
import { useRoles } from "../hooks/useRoles";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CalendarX, ChevronRight, MapPin, Navigation, Plus, Share, Users } from "lucide-react";
import clsx from "clsx";
import { PhonePage, BarButton, Pill, PhoneLoading } from "./ui";
import { WeekStrip } from "./WeekStrip";
import { HoldMenu } from "./HoldMenu";
import { Segmented } from "../components/ui/Segmented";
import { Avatar } from "../components/ui/Avatar";
import { Modal } from "../components/ui/Modal";
import { DayView } from "../components/calendar/DayView";
import { EditShiftSheet } from "../components/shifts/EditShiftSheet";
import { CantMakeIt } from "../components/shifts/CantMakeIt";
import { StorePicker } from "../components/layout/StorePicker";
import { BESIDE_ROLES_COLOR, NO_ROLE_COLOR, shiftStore, shiftsOn, statusNote, workingWith } from "../components/calendar/calendarUtils";
import { useMyShifts, useTeamShifts } from "../hooks/useShifts";
import { useMyDaysOff, useApprovedHolidays } from "../hooks/useHolidays";
import { useClockedShifts } from "../hooks/useTime";
import { useLocations } from "../hooks/useLocations";
import { usePermissions } from "../hooks/usePermissions";
import { useStoreView } from "../hooks/useStoreView";
import { useOverlays } from "../lib/overlays";
import { useAuthStore } from "../stores/authStore";
import * as shiftApi from "../api/shift.api";
import * as userApi from "../api/user.api";
import { addDays, fromDateString, getMonday, isSameDay, toDateString } from "../lib/dateUtils";
import { formatHours, shiftHours, toHours } from "../lib/time";
import { openMap, placeOf } from "../lib/maps";
import { canShare, shareShift } from "../lib/share";
import { STAFF_ROLES, type HolidayRequest, type Shift } from "../types";

type Mode = "mine" | "everyone";

const byStart = (a: Shift, b: Shift) => toHours(a.startTime) - toHours(b.startTime);
const dayTitle = (d: Date) => {
  const today = new Date();
  if (isSameDay(d, today)) return "Today";
  if (isSameDay(d, addDays(today, 1))) return "Tomorrow";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" });
};

// The phone's Schedule: My shifts and the Calendar in one. A week strip to swipe through, then your
// week day by day, or everyone working on the day picked.
export function PhoneSchedule({ initialMode }: { initialMode: Mode }) {
  const { canManageStaff } = usePermissions();
  const openAddShift = useOverlays((o) => o.openAddShift);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [selected, setSelected] = useState(() => new Date());
  const [monday, setMonday] = useState(() => getMonday(new Date()));
  const [editId, setEditId] = useState<string | null>(null);

  // Links from Home and search: ?date=2026-12-14 (and &edit=<shift id> for a manager)
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const d = params.get("date");
    const e = params.get("edit");
    if (!d && !e && !params.get("view")) return;
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      const day = fromDateString(d);
      setSelected(day);
      setMonday(getMonday(day));
      if (canManageStaff) setMode("everyone");
    }
    if (e) setEditId(e);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const today = new Date();
  const onThisWeek = isSameDay(monday, getMonday(today));
  const goToday = () => {
    setMonday(getMonday(today));
    setSelected(today);
  };
  const { data: mine } = useMyShifts();
  const workDays = useMemo(() => new Set((mine ?? []).map((s) => s.date.slice(0, 10))), [mine]);

  return (
    <PhonePage
      title="Schedule"
      right={
        <>
          {(!onThisWeek || !isSameDay(selected, today)) && <BarButton onClick={goToday}>Today</BarButton>}
          {canManageStaff && (
            <BarButton
              label="Add a shift on this day"
              onClick={() => {
                // Where the new shift will show, whoever it's for
                setMode("everyone");
                openAddShift({ date: toDateString(selected) });
              }}
            >
              <Plus />
            </BarButton>
          )}
        </>
      }
      header={
        <div className="flex flex-col gap-3">
          <Segmented<Mode>
            label="Show"
            className="flex w-full"
            value={mode}
            onChange={setMode}
            options={[
              { value: "mine", label: "Mine" },
              { value: "everyone", label: "Everyone" },
            ]}
          />
          <div>
            <p className="tnum mb-1 px-1 text-[13px] font-medium text-fg-3">{monday.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
            <WeekStrip
              monday={monday}
              selected={selected}
              onWeek={(n) => {
                const next = addDays(monday, n * 7);
                setMonday(next);
                // Keep the same weekday picked
                setSelected(addDays(selected, n * 7));
              }}
              onSelect={(d) => {
                setSelected(d);
                if (mode === "mine") document.getElementById(`day-${toDateString(d)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              mark={(d) => (workDays.has(toDateString(d)) ? "dot" : null)}
            />
          </div>
          {canManageStaff && mode === "everyone" && <StorePicker screen="calendar" className="self-start" />}
        </div>
      }
    >
      {mode === "mine" ? (
        <MyWeek monday={monday} shifts={mine} />
      ) : canManageStaff ? (
        <TeamDay day={selected} monday={monday} editId={editId} onEdited={() => setEditId(null)} />
      ) : (
        <WhoIsOnDay day={selected} />
      )}
    </PhonePage>
  );
}

// Your shifts for the week, a heading for each day
function MyWeek({ monday, shifts }: { monday: Date; shifts: Shift[] | undefined }) {
  const user = useAuthStore((s) => s.user);
  const daysOff = useMyDaysOff(user?.id);
  const clocked = useClockedShifts();
  const { data: locations } = useLocations();
  const [cantMake, setCantMake] = useState<Shift | null>(null);
  const booksHolidays = user?.role === "EMPLOYEE" || user?.role === "MANAGER";
  const { data: team } = useTeamShifts(toDateString(monday), toDateString(addDays(monday, 6)));
  const todayKey = toDateString(new Date());
  if (!shifts) return <PhoneLoading rows={3} />;
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const week = shifts.filter((s) => {
    const d = s.date.slice(0, 10);
    return d >= toDateString(monday) && d <= toDateString(addDays(monday, 6));
  });
  const hours = week.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);

  return (
    <div>
      <p className="tnum mb-3 px-1 text-[13px] text-fg-3">
        {week.length ? `${week.length} ${week.length === 1 ? "shift" : "shifts"} · ${formatHours(hours)}` : "No shifts this week"}
      </p>
      {days.map((d) => {
        const key = toDateString(d);
        const on = week.filter((s) => s.date.slice(0, 10) === key).sort(byStart);
        const past = key < todayKey;
        const mates = [...new Map(workingWith(team, user?.id, d).map((s) => [s.userId, s.user?.firstName ?? ""])).values()];
        return (
          <section key={key} id={`day-${key}`} className={clsx("scroll-mt-[120px]", past && "opacity-60")}>
            <h2 className={clsx("px-1 pb-1.5 pt-2 text-[15px] font-semibold", key === todayKey ? "text-iris" : "text-fg")}>{dayTitle(d)}</h2>
            {on.length ? (
              <div className="mb-2 divide-y divide-line-soft overflow-hidden rounded-card bg-white">
                {on.map((s) => {
                  const off = daysOff.get(key);
                  const started = clocked.get(s.id);
                  const store = s.location ?? s.rota?.location?.name;
                  const place = placeOf(locations, store);
                  return (
                    <HoldMenu
                      key={s.id}
                      label={`${s.startTime} to ${s.endTime}`}
                      items={[
                        { label: "Directions", icon: Navigation, hidden: !place, onSelect: () => place && openMap(place) },
                        { label: "Share", icon: Share, hidden: !canShare(), onSelect: () => shareShift(s) },
                        { label: "Can't make it", icon: CalendarX, danger: true, hidden: !booksHolidays || past || !!off || !!started, onSelect: () => setCantMake(s) },
                      ]}
                    >
                      <Link to={`/my-shifts/${s.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-line-soft">
                        <span className="min-w-0 flex-1">
                          <span className="tnum block text-[17px] font-semibold">
                            {s.startTime} – {s.endTime}
                          </span>
                          <span className="flex items-center gap-1 text-[13px] text-fg-3">
                            {formatHours(shiftHours(s.startTime, s.endTime))}
                            {store && (
                              <>
                                <span aria-hidden="true">·</span>
                                <MapPin className="h-3 w-3" />
                                {store}
                              </>
                            )}
                          </span>
                          {mates.length > 0 && (
                            <span className="flex min-w-0 items-center gap-1 text-[13px] text-fg-3">
                              <Users className="h-3 w-3 flex-shrink-0" />
                              <span className="truncate">
                                With {mates.length > 3 ? `${mates.slice(0, 2).join(", ")} and ${mates.length - 2} others` : new Intl.ListFormat("en-GB").format(mates)}
                              </span>
                            </span>
                          )}
                        </span>
                        {started === "open" ? (
                          <Pill tone="ok">Clocked in</Pill>
                        ) : off ? (
                          <Pill tone={off === "APPROVED" ? "gray" : "warn"}>{off === "APPROVED" ? "Day off" : "Day off asked"}</Pill>
                        ) : s.status === "ADDITIONAL" ? (
                          <Pill tone="ok">Extra</Pill>
                        ) : null}
                        <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />
                      </Link>
                    </HoldMenu>
                  );
                })}
              </div>
            ) : (
              <p className="mb-2 px-1 text-[15px] text-fg-3">Off</p>
            )}
          </section>
        );
      })}
      <CantMakeIt shift={cantMake} onClose={() => setCantMake(null)} />
    </div>
  );
}

// Staff: everyone working on the day at your stores, names and times only
function WhoIsOnDay({ day }: { day: Date }) {
  const me = useAuthStore((s) => s.user?.id);
  const date = toDateString(day);
  const { data: shifts, isLoading } = useQuery({ queryKey: ["whoIsOn", date], queryFn: () => shiftApi.getWhoIsOn(date) });
  if (isLoading) return <PhoneLoading rows={4} />;
  const list = [...(shifts ?? [])].sort(byStart);
  const stores = new Set(list.map((s) => shiftStore(s)).filter(Boolean));
  return (
    <div>
      <h2 className="px-1 pb-1.5 text-[15px] font-semibold">{dayTitle(day)}</h2>
      {!list.length ? (
        <div className="flex flex-col items-center px-6 py-12 text-center">
          <Users className="h-9 w-9 text-fg-3/60" />
          <p className="mt-2 text-[15px] text-fg-3">No one's working</p>
        </div>
      ) : (
        <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
          {list.map((s) => (
            <div key={s.id} className={clsx("flex items-center gap-3 px-4 py-2.5", s.userId === me && "bg-iris-soft/40")}>
              <Avatar userId={s.user?.id} firstName={s.user?.firstName} lastName={s.user?.lastName} size="lg" self={s.userId === me} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px]">{s.userId === me ? "You" : s.user ? `${s.user.firstName} ${s.user.lastName}` : "Open shift"}</span>
                {stores.size > 1 && <span className="block text-[13px] text-fg-3">{shiftStore(s)}</span>}
              </span>
              <span className="tnum text-[15px] text-fg-2">
                {s.startTime} – {s.endTime}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Managers: the day's rota at the stores in view, each shift opening to change it
function TeamDay({ day, monday, editId, onEdited }: { day: Date; monday: Date; editId: string | null; onEdited: () => void }) {
  const { canEditStore, calendarStores, homeStore, isManager } = usePermissions();
  const { data: roles } = useRoles(isManager);
  const userId = useAuthStore((s) => s.user?.id);
  const { store: sharedStore, multi: sharedPicker, inScope, inScopeName } = useStoreView("calendar");
  // As on the calendar: assistant managers who also work at another store see one store at a time
  const oneStoreAtATime = !!calendarStores && calendarStores.length > 1;
  const locationFilter = sharedPicker
    ? oneStoreAtATime
      ? sharedStore && sharedStore.id !== homeStore?.id && calendarStores.some((c) => c.id === sharedStore.id)
        ? sharedStore.name
        : ""
      : (sharedStore?.name ?? "")
    : "";
  const viewingOtherStore = oneStoreAtATime && !!locationFilter && locationFilter !== homeStore?.name;
  const from = toDateString(monday);
  const to = toDateString(addDays(monday, 6));
  const { data: allShifts, isLoading } = useQuery({
    queryKey: ["allShifts", from, to, locationFilter],
    queryFn: () => shiftApi.getAllShifts(from, to, locationFilter || undefined),
  });
  const { data: holidayData } = useApprovedHolidays(from, to);
  const { data: employees } = useQuery({ queryKey: ["users", "EMPLOYEE"], queryFn: () => userApi.listUsers(STAFF_ROLES) });
  const { data: locations } = useLocations();
  const [editing, setEditing] = useState<Shift | null>(null);
  const [pick, setPick] = useState<Shift[] | null>(null);

  const homeOf = new Map((employees ?? []).map((e) => [e.id, e.locationId]));
  const shifts = (allShifts ?? []).filter((s) => inScopeName(shiftStore(s)));
  const holidays: HolidayRequest[] = (holidayData ?? []).filter((h) => (!viewingOtherStore || h.userId === userId) && (h.userId === userId || inScope(homeOf.get(h.userId))));
  const canEdit = (s: Shift) => canEditStore(shiftStore(s));
  const multiStore = (locations?.length ?? 0) > 1;

  // A link that opens one shift to change (search, Home)
  const opened = useRef(false);
  useEffect(() => {
    if (!editId || opened.current) return;
    const s = shifts.find((x) => x.id === editId);
    if (!s) return;
    opened.current = true;
    onEdited();
    if (canEdit(s)) setEditing(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, shifts]);

  if (isLoading) return <PhoneLoading rows={4} />;
  return (
    <div>
      <h2 className="px-1 pb-1.5 text-[15px] font-semibold">{dayTitle(day)}</h2>
      <div className="overflow-hidden rounded-card bg-white">
        <DayView
          day={day}
          shifts={shiftsOn(shifts, day)}
          holidays={holidays.filter((h) => isSameDay(h.date, day))}
          colorOf={(s) => roleOfShift(s)?.color || (roles?.length ? BESIDE_ROLES_COLOR : NO_ROLE_COLOR)}
          canEdit={canEdit}
          onEdit={(s) => canEdit(s) && setEditing(s)}
          onPick={setPick}
          showStore={multiStore && !locationFilter}
          now={new Date()}
        />
      </div>
      {!shiftsOn(shifts, day).length && (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[13px] text-fg-3">
          <CalendarDays className="h-4 w-4" /> Tap + to add a shift on this day
        </p>
      )}

      {/* A person with two shifts that day: which one */}
      <Modal open={!!pick} onClose={() => setPick(null)} title={pick?.[0]?.user ? `${pick[0].user.firstName} ${pick[0].user.lastName}` : "Shifts"}>
        <div className="divide-y divide-line-soft overflow-hidden rounded-card border border-line">
          {pick?.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={!canEdit(s)}
              onClick={() => {
                setPick(null);
                setEditing(s);
              }}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-line-soft"
            >
              <span>
                <span className="tnum block text-[16px] font-semibold">
                  {s.startTime} – {s.endTime}
                </span>
                <span className="block text-[13px] text-fg-3">{[shiftStore(s), statusNote(s), s.notes].filter(Boolean).join(" · ") || "Assigned"}</span>
              </span>
            </button>
          ))}
        </div>
      </Modal>
      <EditShiftSheet shift={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
