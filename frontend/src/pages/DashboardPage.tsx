import { useState } from "react";
import { ClockCard } from "../components/time/ClockCard";
import { DirectionsLink } from "../components/shifts/DirectionsLink";
import { useClockedShifts } from "../hooks/useTime";
import { Link } from "react-router-dom";
import { CantMakeIt } from "../components/shifts/CantMakeIt";
import { useMyDaysOff } from "../hooks/useHolidays";
import { CalendarDays, ChevronRight, MapPin, ShoppingBag } from "lucide-react";
import clsx from "clsx";
import { useAuthStore } from "../stores/authStore";
import { TopBar } from "../components/layout/TopBar";
import { Card, CardHeader } from "../components/ui/Card";
import { ListSkeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { ShiftRow } from "../components/shifts/ShiftRow";
import { SHIFT_STATUS_LABELS } from "../lib/constants";
import { useMyShifts, useAvailableShifts } from "../hooks/useShifts";
import { addDays, getMonday, isSameDay, toDateString } from "../lib/dateUtils";
import { shiftHours, toHours, formatHours } from "../lib/time";
import type { Shift } from "../types";
import { useIsDesktop } from "../hooks/useMediaQuery";

function whenLabel(date: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const days = Math.round((d.getTime() - today.getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

// A shift is upcoming until it ends
function isUpcoming(s: Shift, now: Date) {
  const day = new Date(s.date);
  if (toDateString(day) > toDateString(now)) return true;
  if (toDateString(day) < toDateString(now)) return false;
  const end = toHours(s.startTime) + shiftHours(s.startTime, s.endTime);
  return end > now.getHours() + now.getMinutes() / 60;
}

// Employee home: the next shift up front, this week at a glance, and what's coming up
export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const isDesktop = useIsDesktop();
  const { data: shifts, isLoading } = useMyShifts();
  const { data: openShifts } = useAvailableShifts();
  const now = new Date();

  const upcoming = (shifts ?? [])
    .filter((s) => isUpcoming(s, now))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || toHours(a.startTime) - toHours(b.startTime));
  const next = upcoming[0];
  const clocked = useClockedShifts();
  const daysOff = useMyDaysOff(user?.id);
  const [cantMake, setCantMake] = useState<Shift | null>(null);
  const later = upcoming.slice(1, 6);

  const monday = getMonday(now);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const dayShifts = (shifts ?? []).filter((s) => isSameDay(s.date, date));
    return { date, dayShifts, today: isSameDay(date, now) };
  });
  const weekHours = week.reduce((sum, d) => sum + d.dayShifts.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0), 0);
  const openCount = openShifts?.length ?? 0;

  return (
    <>
      <TopBar
        home
        eyebrow={now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
        title={`Hi, ${user?.firstName ?? ""}`}
      />
      <div className="grid max-w-[1200px] items-start gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 md:gap-5">
          <ClockCard />
          {isLoading ? (
            <div className="space-y-3 rounded-sheet bg-ink p-6" aria-label="Loading"><span className="block h-4 w-32 animate-pulse rounded bg-white/10" /><span className="block h-8 w-48 animate-pulse rounded bg-white/10" /><span className="block h-4 w-40 animate-pulse rounded bg-white/10" /></div>
          ) : next ? (
            <section aria-label="Next shift" className="rounded-sheet bg-ink px-[18px] pb-[18px] pt-4 text-white shadow-float sm:px-6 sm:pb-6 sm:pt-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-[0.08em] text-[#b4b9c3]">NEXT SHIFT</span>
                <span className="rounded-full bg-iris/30 px-2.5 py-0.5 text-xs font-medium text-[#c7c8fa]">{whenLabel(new Date(next.date))}</span>
              </div>
              <div className="tnum mt-2 text-[32px] font-semibold leading-[38px] tracking-[-0.03em] sm:text-[40px] sm:leading-[46px]">
                {next.startTime} – {next.endTime}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-[#b4b9c3]">
                <span>
                  {new Date(next.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                  {formatHours(shiftHours(next.startTime, next.endTime)).replace("h", " hours")}
                </span>
                {(next.location ?? next.rota?.location?.name) && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {next.location ?? next.rota?.location?.name}
                  </span>
                )}
                <DirectionsLink storeName={next.location ?? next.rota?.location?.name} className="text-[#c7c8fa]" />
                {next.status !== "ASSIGNED" && <span>{SHIFT_STATUS_LABELS[next.status]}</span>}
              </div>
              {next.notes && <p className="mt-3 rounded-[10px] bg-ink-2 px-3 py-2 text-[13px] text-[#d5d8de]">{next.notes}</p>}
              <div className="mt-4 grid grid-cols-2 gap-2">
                {/* Asks for that day off, tied to this shift; once approved it opens for others */}
                {/* Started: leaving early is on the clock card, not a day off */}
                {clocked.has(next.id) ? (
                  <span className="flex h-[42px] items-center justify-center rounded-xl bg-ink-2 text-sm font-medium text-white/80">
                    {clocked.get(next.id) === "open" ? "You're clocked in" : "Clocked out"}
                  </span>
                ) : daysOff.has(next.date.slice(0, 10)) ? (
                  <Link to="/holidays" className="flex h-[42px] items-center justify-center rounded-xl bg-ink-2 text-sm font-medium text-white/80 hover:bg-ink-3">
                    {daysOff.get(next.date.slice(0, 10)) === "APPROVED" ? "Day off approved" : "Day off requested"}
                  </Link>
                ) : (
                  <button type="button" onClick={() => setCantMake(next)} className="flex h-[42px] items-center justify-center rounded-xl bg-ink-2 text-sm font-medium text-white hover:bg-ink-3">
                    Can't make it
                  </button>
                )}
                <Link to="/calendar" className="flex h-[42px] items-center justify-center rounded-xl bg-white text-sm font-medium text-fg hover:bg-canvas">
                  {isDesktop ? "View calendar" : "Full schedule"}
                </Link>
              </div>
            </section>
          ) : (
            <Card>
              <EmptyState icon={CalendarDays} title="No upcoming shifts" description="When your next rota is published, your shifts will show here." />
            </Card>
          )}

          <Card padding={false}>
            <CardHeader title="This week" subtitle={`${formatHours(weekHours)} scheduled`} className="pb-2" />
            <div className="tnum grid grid-cols-7 gap-1 px-2.5 pb-3 text-center sm:px-4">
              {week.map(({ date, dayShifts, today }) => {
                const extra = dayShifts.some((s) => s.status === "ADDITIONAL");
                return (
                  <div
                    key={date.toISOString()}
                    aria-label={`${date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}: ${dayShifts.length ? dayShifts.map((s) => `${s.startTime} to ${s.endTime}`).join(", ") : "day off"}`}
                    className={clsx("flex h-[60px] flex-col items-center justify-center rounded-xl", today ? "bg-ink text-white" : "text-fg")}
                  >
                    <span className={clsx("text-[11px] font-medium", today ? "text-white/75" : "text-fg-3")}>
                      {date.toLocaleDateString("en-GB", { weekday: "narrow" })}
                    </span>
                    <span className="text-base font-semibold">{date.getDate()}</span>
                    <span
                      className={clsx(
                        "mt-0.5 h-[5px] w-[5px] rounded-full",
                        dayShifts.length === 0 ? "bg-transparent" : extra ? "bg-ok-bright" : today ? "bg-iris-light" : "bg-iris",
                      )}
                    />
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4 md:gap-5">
          <Card padding={false} className="overflow-hidden">
            <CardHeader
              title="Coming up"
              actions={<Link to="/my-shifts" className="text-[13px] font-medium text-iris hover:text-iris-hover max-md:-my-3 max-md:px-1 max-md:py-3">All shifts</Link>}
              className="pb-1"
            />
            {isLoading ? (
              <ListSkeleton rows={3} avatar={false} />
            ) : later.length === 0 ? (
              <p className="px-5 pb-5 pt-1 text-[13px] text-fg-3">Nothing else scheduled yet.</p>
            ) : (
              <div className="divide-y divide-line-soft">
                {later.map((s) =>
                  // Phones: each opens its own page
                  isDesktop ? (
                    <ShiftRow key={s.id} shift={s} className="py-2.5" />
                  ) : (
                    <Link key={s.id} to={`/my-shifts/${s.id}`} className="block active:bg-line-soft">
                      <span className="flex items-center pr-4">
                        <ShiftRow shift={s} className="min-w-0 flex-1 py-2.5" hideStatus={s.status === "ASSIGNED"} />
                        <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />
                      </span>
                    </Link>
                  ),
                )}
              </div>
            )}
          </Card>

          <Link to="/shift-pot" className="flex items-center gap-3 rounded-card border border-line bg-white px-4 py-3 shadow-card transition-colors hover:border-line-strong">
            <span className="flex h-[38px] w-[38px] flex-shrink-0 items-center justify-center rounded-xl bg-iris-soft text-iris">
              <ShoppingBag className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-fg">
                {openCount > 0 ? `${openCount} open ${openCount === 1 ? "shift" : "shifts"} to pick up` : "Shift pot"}
              </span>
              <span className="block text-[13px] text-fg-3">{openCount > 0 ? "Pick up extra hours" : "No open shifts right now"}</span>
            </span>
            <ChevronRight className="h-4 w-4 text-fg-3" />
          </Link>
        </div>
      </div>
      <CantMakeIt shift={cantMake} onClose={() => setCantMake(null)} />
    </>
  );
}
