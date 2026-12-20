import clsx from "clsx";
import { PersonLink } from "../people/PersonLink";
import { CalendarClock } from "lucide-react";
import type { Shift } from "../../types";
import { toHours, shiftHours } from "../../lib/time";
import { Avatar } from "../ui/Avatar";
import { EmptyState } from "../ui/EmptyState";
import { ShiftTimeline, type TimelineRow } from "../timeline/ShiftTimeline";
import { fitHours } from "../timeline/fitHours";
import { groupByPerson, personName } from "../calendar/calendarUtils";

const span = (s: Shift) => {
  const start = toHours(s.startTime);
  return { start, end: start + shiftHours(s.startTime, s.endTime) };
};

// Today's shifts as a timeline: one row per person, a line at the current time, finished shifts greyed
// out. The hours fit the day's shifts. On phones it becomes a compact list with small bars.
// onOpen: clicking a shift opens it (to edit it, if they can)
export function TodayTimeline({ shifts, now = new Date(), onOpen }: { shifts: Shift[]; now?: Date; onOpen?: (s: Shift) => void }) {
  const nowH = now.getHours() + now.getMinutes() / 60;

  if (shifts.length === 0) {
    return <EmptyState icon={CalendarClock} title="Nobody is on today" description="Shifts for today will show here once a rota is published." />;
  }

  const groups = groupByPerson(shifts);
  const barClass = (s: Shift) => {
    const { end } = span(s);
    if (end <= nowH) return "bg-line text-fg-2";
    if (s.status === "AVAILABLE" || !s.userId) return "hatch-open border border-line text-fg-2";
    return s.status === "ADDITIONAL" ? "bg-ok text-white" : "bg-iris text-white";
  };

  const rows: TimelineRow[] = groups.map((group) => {
    const first = group[0];
    const finished = group.every((s) => span(s).end <= nowH);
    return {
      id: first.id,
      label: (
        <>
          {first.user ? (
            <Avatar userId={first.user.id} firstName={first.user.firstName} lastName={first.user.lastName} size="sm" />
          ) : (
            <span className="hatch-open flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-line text-[11px] font-semibold text-fg-2">?</span>
          )}
          <PersonLink userId={first.userId} className={clsx("truncate text-[13px] font-medium", finished ? "text-fg-3" : "text-fg")}>
            {personName(first)}
          </PersonLink>
        </>
      ),
      bars: group.map((s) => ({
        id: s.id,
        ...span(s),
        startTime: s.startTime,
        endTime: s.endTime,
        className: barClass(s),
        title: `${personName(s)}, ${s.startTime} to ${s.endTime}${span(s).end <= nowH ? ", finished" : ""}`,
        onClick: onOpen ? () => onOpen(s) : undefined,
      })),
    };
  });

  // The phone list uses the same fitted hours for its small bars
  const { lo, hi } = fitHours(shifts.map(span), nowH);
  const pct = (h: number) => ((Math.min(Math.max(h, lo), hi) - lo) / (hi - lo)) * 100;

  return (
    <>
      <div className="hidden px-5 pb-5 sm:block">
        <ShiftTimeline sections={[{ id: "today", rows }]} now={nowH} />
      </div>

      <ul className="sm:hidden">
        {groups.map((group) => {
          const first = group[0];
          const finished = group.every((s) => span(s).end <= nowH);
          return (
            <li
              key={first.id}
              className={clsx("flex items-center gap-3 border-t border-line-soft px-4 py-2.5", onOpen && "cursor-pointer active:bg-canvas")}
              onClick={onOpen ? () => onOpen(first) : undefined}
            >
              {first.user ? (
                <Avatar userId={first.user.id} firstName={first.user.firstName} lastName={first.user.lastName} size="md" />
              ) : (
                <span className="hatch-open flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-line text-xs font-semibold text-fg-2">?</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{personName(first)}</p>
                <p className="tnum text-[13px] text-fg-3">
                  {group.map((s) => `${s.startTime} – ${s.endTime}`).join(", ")}
                  {finished && " · finished"}
                </p>
              </div>
              <span className="relative h-2 w-24 flex-shrink-0 rounded-full bg-line-soft" aria-hidden="true">
                {group.map((s) => {
                  const { start, end } = span(s);
                  return (
                    <span
                      key={s.id}
                      className={clsx("absolute inset-y-0 rounded-full", end <= nowH ? "bg-line-strong" : s.status === "ADDITIONAL" ? "bg-ok" : "bg-iris")}
                      style={{ left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%` }}
                    />
                  );
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
