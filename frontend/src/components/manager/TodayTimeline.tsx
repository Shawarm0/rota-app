import clsx from "clsx";
import { CalendarClock } from "lucide-react";
import type { Shift } from "../../types";
import { toHours, shiftHours } from "../../lib/time";
import { Avatar } from "../ui/Avatar";
import { EmptyState } from "../ui/EmptyState";

interface Row {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  start: number;
  end: number;
  label: string;
  status: Shift["status"];
  finished: boolean;
}

// Today's shifts as a timeline: one bar per person across the opening hours, a line at the current time,
// and finished shifts greyed out. On phones it becomes a compact list with small bars.
export function TodayTimeline({ shifts, now = new Date() }: { shifts: Shift[]; now?: Date }) {
  const nowH = now.getHours() + now.getMinutes() / 60;
  const rows: Row[] = shifts
    .map((s) => {
      const start = toHours(s.startTime);
      const end = start + shiftHours(s.startTime, s.endTime);
      const firstName = s.user?.firstName ?? "";
      const lastName = s.user?.lastName ?? "";
      return {
        id: s.id,
        firstName,
        lastName,
        name: s.user ? `${firstName} ${lastName}` : "Open shift",
        start,
        end,
        label: `${s.startTime} – ${s.endTime}`,
        status: s.status,
        finished: end <= nowH,
      };
    })
    .sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));

  if (rows.length === 0) {
    return <EmptyState icon={CalendarClock} title="Nobody is on today" description="Shifts for today will show here once a rota is published." />;
  }

  // The axis covers every shift, on whole even hours, at least 06:00–22:00
  const axisStart = Math.min(6, Math.floor(Math.min(...rows.map((r) => r.start)) / 2) * 2);
  const axisEnd = Math.max(22, Math.ceil(Math.max(...rows.map((r) => r.end)) / 2) * 2);
  const span = axisEnd - axisStart;
  const pct = (h: number) => `${((Math.min(Math.max(h, axisStart), axisEnd) - axisStart) / span) * 100}%`;
  const ticks: number[] = [];
  const showNow = nowH >= axisStart && nowH <= axisEnd;
  // Leave room for the current-time label
  for (let h = axisStart; h <= axisEnd; h += 2) if (!showNow || Math.abs(h - nowH) > 0.9) ticks.push(h);
  const nowLabel = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  const barClass = (r: Row) =>
    r.finished
      ? "bg-line text-fg-2"
      : r.status === "ADDITIONAL"
        ? "bg-ok text-white"
        : r.status === "AVAILABLE"
          ? "hatch-open border border-line text-fg-2"
          : "bg-iris text-white";

  return (
    <>
      {/* Desktop and tablet: timeline */}
      <div className="hidden overflow-x-auto px-5 pb-4 sm:block">
        <div className="relative min-w-[560px]">
          <div className="relative ml-[150px] h-6">
            {ticks.map((h) => (
              <span key={h} className="tnum absolute -translate-x-1/2 text-[11.5px] text-fg-3" style={{ left: pct(h) }}>
                {String(h % 24).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          <div className="relative">
            <div
              className="absolute inset-y-0 left-[150px] right-0"
              style={{
                backgroundImage: "linear-gradient(to right, var(--color-line-soft) 1px, transparent 1px)",
                backgroundSize: `${(2 / span) * 100}% 100%`,
              }}
            />
            {showNow && (
              <div
                className="absolute -top-1.5 bottom-0 z-[2] w-0.5 bg-[#f04438]"
                style={{ left: `calc(150px + (100% - 150px) * ${(nowH - axisStart) / span})` }}
              >
                <span className="tnum absolute -top-[22px] left-1/2 -translate-x-1/2 rounded-md bg-[#f04438] px-1.5 text-[11px] font-semibold leading-[18px] text-white">{nowLabel}</span>
              </div>
            )}
            {rows.map((r) => (
              <div key={r.id} className="relative flex h-[42px] items-center">
                <div className="flex w-[150px] flex-shrink-0 items-center gap-2 pr-2 text-[13px] font-medium">
                  <Avatar firstName={r.firstName} lastName={r.lastName} size="xs" />
                  <span className="truncate">{r.name}</span>
                </div>
                <div className="relative h-[30px] flex-1">
                  <div
                    className={clsx(
                      "tnum absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap rounded-[7px] px-2.5 text-xs font-semibold",
                      barClass(r),
                    )}
                    style={{ left: pct(r.start), width: `calc(${pct(r.end)} - ${pct(r.start)})` }}
                    title={`${r.name}, ${r.label}`}
                  >
                    {r.label}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Phones: list with a small bar showing where each shift falls in the day */}
      <ul className="sm:hidden">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 border-t border-line-soft px-4 py-2.5">
            <Avatar firstName={r.firstName} lastName={r.lastName} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{r.name}</p>
              <p className="tnum text-[13px] text-fg-3">{r.finished ? `${r.label} · finished` : r.label}</p>
            </div>
            <span className="relative h-2 w-24 flex-shrink-0 rounded-full bg-line-soft">
              <span
                className={clsx("absolute inset-y-0 rounded-full", r.finished ? "bg-line-strong" : r.status === "ADDITIONAL" ? "bg-ok" : "bg-iris")}
                style={{ left: pct(r.start), width: `calc(${pct(r.end)} - ${pct(r.start)})` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
