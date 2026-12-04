import clsx from "clsx";
import type { Shift } from "../../types";
import { shiftHours, formatHours } from "../../lib/time";
import { addDays, toDateString } from "../../lib/dateUtils";

// Scheduled hours for each day of a week, rota hours with additional hours stacked on top
// onOpenDay: clicking a day's bar opens it (in the calendar)
export function WeekHoursChart({ shifts, weekStart, onOpenDay }: { shifts: Shift[]; weekStart: Date; onOpenDay?: (date: string) => void }) {
  const today = toDateString(new Date());
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const key = toDateString(date);
    let rota = 0;
    let extra = 0;
    for (const s of shifts) {
      // Open shifts aren't anyone's hours yet
      if (!s.userId || toDateString(new Date(s.date)) !== key) continue;
      const h = shiftHours(s.startTime, s.endTime);
      if (s.status === "ADDITIONAL") extra += h;
      else rota += h;
    }
    return { key, label: key === today ? "Today" : date.toLocaleDateString("en-GB", { weekday: "short" }), rota, extra, isToday: key === today };
  });
  const max = Math.max(8, ...days.map((d) => d.rota + d.extra));
  const barArea = 150;

  return (
    <div className="px-4 pb-4 sm:px-5">
      <div className="grid h-[190px] grid-cols-7 items-end gap-2 border-b border-line pb-1 sm:gap-3.5">
        {days.map((d) => (
          <button
            key={d.key}
            type="button"
            disabled={!onOpenDay}
            onClick={() => onOpenDay?.(d.key)}
            title={onOpenDay ? `Open ${d.label} in the calendar` : undefined}
            className="group flex h-full flex-col items-center justify-end rounded-lg enabled:cursor-pointer enabled:hover:bg-canvas"
          >
            <span className="tnum mb-1.5 text-xs font-semibold text-fg">{d.rota + d.extra > 0 ? formatHours(d.rota + d.extra) : "–"}</span>
            <div className="flex w-full max-w-11 flex-col gap-0.5 transition-[filter] group-enabled:group-hover:brightness-95" role="img" aria-label={`${d.label}: ${formatHours(d.rota)} rota, ${formatHours(d.extra)} additional`}>
              {d.extra > 0 && <div className="rounded-t bg-ok-bright" style={{ height: (d.extra / max) * barArea }} />}
              {d.rota > 0 && (
                <div
                  className={clsx(d.extra > 0 ? "rounded-b" : "rounded", d.isToday ? "bg-iris" : "bg-indigo-200")}
                  style={{ height: (d.rota / max) * barArea }}
                />
              )}
            </div>
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-2 sm:gap-3.5">
        {days.map((d) => (
          <span key={d.key} className={clsx("text-center text-xs", d.isToday ? "font-semibold text-fg" : "text-fg-3")}>
            {d.label}
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-fg-2">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-indigo-200" />Rota</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-ok-bright" />Additional</span>
      </div>
    </div>
  );
}
