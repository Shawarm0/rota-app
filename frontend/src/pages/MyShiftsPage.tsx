import { useState } from "react";
import { CalendarPlus, CalendarX, Clock, Map as MapIcon, Navigation, Users } from "lucide-react";
import { useLocations } from "../hooks/useLocations";
import { defaultMapName, openMap, placeOf } from "../lib/maps";
import { Link } from "react-router-dom";
import { Menu } from "../components/ui/Menu";
import { CantMakeIt } from "../components/shifts/CantMakeIt";
import { useClockedShifts } from "../hooks/useTime";
import { WhoIsOn } from "../components/shifts/WhoIsOn";
import { useMyDaysOff } from "../hooks/useHolidays";
import { TopBar } from "../components/layout/TopBar";
import { Card, CardHeader } from "../components/ui/Card";
import { CardSkeleton } from "../components/ui/Skeleton";
import { buttonClass } from "../components/ui/styles";
import { useAuthStore } from "../stores/authStore";
import { EmptyState } from "../components/ui/EmptyState";
import { Button } from "../components/ui/Button";
import { ShiftRow } from "../components/shifts/ShiftRow";
import { useMyShifts } from "../hooks/useShifts";
import { addDays, formatShortDate, getMonday, toDateString } from "../lib/dateUtils";
import { formatHours, shiftHours, toHours } from "../lib/time";
import type { Shift } from "../types";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { PhoneSchedule } from "../phone/Schedule";

function weekTitle(monday: Date, thisMonday: Date) {
  const diff = Math.round((monday.getTime() - thisMonday.getTime()) / (7 * 86_400_000));
  if (diff === 0) return "This week";
  if (diff === 1) return "Next week";
  if (diff === -1) return "Last week";
  return `Week of ${formatShortDate(monday)}`;
}

function groupByWeek(shifts: Shift[], thisMonday: Date) {
  const groups = new Map<string, { monday: Date; shifts: Shift[] }>();
  for (const s of shifts) {
    const monday = getMonday(new Date(s.date));
    const key = toDateString(monday);
    if (!groups.has(key)) groups.set(key, { monday, shifts: [] });
    groups.get(key)!.shifts.push(s);
  }
  return [...groups.values()].map((g) => ({
    ...g,
    title: weekTitle(g.monday, thisMonday),
    range: `${formatShortDate(g.monday)} – ${formatShortDate(addDays(g.monday, 6))}`,
    hours: g.shifts.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0),
  }));
}

const byTime = (a: Shift, b: Shift) => new Date(a.date).getTime() - new Date(b.date).getTime() || toHours(a.startTime) - toHours(b.startTime);

function MyShiftsPageDesktop() {
  const { data: shifts, isLoading } = useMyShifts();
  const feedOn = useAuthStore((s) => !!s.user?.calendarToken);
  const [showPast, setShowPast] = useState(false);
  const todayKey = toDateString(new Date());
  const thisMonday = getMonday(new Date());

  const all = [...(shifts ?? [])].sort(byTime);
  const upcoming = all.filter((s) => toDateString(new Date(s.date)) >= todayKey);
  const past = all.filter((s) => toDateString(new Date(s.date)) < todayKey).reverse();
  const groups = groupByWeek(upcoming, thisMonday);
  const pastGroups = groupByWeek(past, thisMonday);

  // Each upcoming shift: ask for the day off if they can't make it, or see who else is on
  const user = useAuthStore((s) => s.user);
  const booksHolidays = user?.role === "EMPLOYEE" || user?.role === "MANAGER";
  const daysOff = useMyDaysOff(user?.id);
  const [cantMake, setCantMake] = useState<Shift | null>(null);
  const clocked = useClockedShifts();
  // Stores with a location set can be opened in a map app
  const { data: locations } = useLocations();
  // The only place staff see who else is working: everyone on that day, read-only
  const [whoDay, setWhoDay] = useState<string | null>(null);
  const shiftAction = (s: Shift) => {
    const day = s.date.slice(0, 10);
    const off = daysOff.get(day);
    if (off) return <span className="text-[12px] font-medium text-fg-3">{off === "APPROVED" ? "Day off approved" : "Day off requested"}</span>;
    // Already started: leaving early is on the clock card instead
    const started = clocked.get(s.id);
    const place = placeOf(locations, s.location ?? s.rota?.location?.name);
    const usual = defaultMapName();
    return (
      <Menu
        label={`Options for your ${new Date(s.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} shift`}
        items={[
          { label: "Can't make it", icon: CalendarX, onSelect: () => setCantMake(s), hidden: !booksHolidays || !!started },
          { label: "See who's on that day", icon: Users, onSelect: () => setWhoDay(day) },
          // Their phone's own map app first, Google Maps as the other choice
          { label: `Directions${usual === "your map app" ? "" : ` (${usual})`}`, icon: Navigation, onSelect: () => place && openMap(place), hidden: !place },
          { label: "Open in Google Maps", icon: MapIcon, onSelect: () => place && openMap(place, "google"), hidden: !place || usual === "Google Maps" },
        ]}
      />
    );
  };

  return (
    <>
      <TopBar
        title="My shifts"
        subtitle={isLoading ? undefined : `${upcoming.length} upcoming · ${formatHours(upcoming.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0))}`}
        actions={
          <Link to="/settings#calendar" className={buttonClass("secondary")}>
            <CalendarPlus className="h-4 w-4" /> {feedOn ? "Calendar link" : "Add to my calendar"}
          </Link>
        }
      />
      <div className="flex max-w-[880px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        {isLoading ? (
          <CardSkeleton rows={4} />
        ) : all.length === 0 ? (
          <Card>
            <EmptyState icon={Clock} title="No shifts" description="You don't have any published shifts yet." />
          </Card>
        ) : (
          <>
            {groups.length === 0 && (
              <Card>
                <EmptyState icon={Clock} title="No upcoming shifts" description="When your next rota is published, your shifts will show here." />
              </Card>
            )}
            {groups.map((g) => (
              <Card key={g.title} padding={false} className="overflow-hidden">
                <CardHeader title={g.title} subtitle={`${g.range} · ${formatHours(g.hours)}`} divided />
                <div className="divide-y divide-line-soft">
                  {g.shifts.map((s) => (
                    <ShiftRow key={s.id} shift={s} action={shiftAction(s)} />
                  ))}
                </div>
              </Card>
            ))}

            {past.length > 0 && (
              <div className="flex justify-center">
                <Button variant="ghost" size="sm" onClick={() => setShowPast(!showPast)}>
                  {showPast ? "Hide past shifts" : `Show past shifts (${past.length})`}
                </Button>
              </div>
            )}
            {showPast &&
              pastGroups.map((g) => (
                <Card key={`past-${g.title}`} padding={false} className="overflow-hidden opacity-90">
                  <CardHeader title={g.title} subtitle={`${g.range} · ${formatHours(g.hours)}`} divided />
                  <div className="divide-y divide-line-soft">
                    {g.shifts.map((s) => (
                      <ShiftRow key={s.id} shift={s} />
                    ))}
                  </div>
                </Card>
              ))}
          </>
        )}
      </div>
      <CantMakeIt shift={cantMake} onClose={() => setCantMake(null)} />
      <WhoIsOn date={whoDay} onClose={() => setWhoDay(null)} />
    </>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function MyShiftsPage() {
  const isDesktop = useIsDesktop();
  return isDesktop ? <MyShiftsPageDesktop /> : <PhoneSchedule initialMode="mine" />;
}
