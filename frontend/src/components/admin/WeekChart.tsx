import { useState } from "react";
import clsx from "clsx";
import type { AdminWeek } from "../../api/admin.api";
import { METRICS, amount, weekLabel, type Metric } from "../../lib/adminStats";

// One number, week by week. Shows this week beside last week; pointing at (or dragging along) a bar shows that week.
export function WeekChart({ metric, weeks, className }: { metric: Metric; weeks: AdminWeek[]; className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const { label, hint, unit } = METRICS.find((m) => m.id === metric)!;
  const values = weeks.map((w) => w[metric]);
  const last = weeks.length - 1;
  const max = Math.max(1, ...values);
  const at = active ?? last;

  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setActive(Math.min(last, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * weeks.length))));
  };
  const clear = () => setActive(null);

  return (
    <figure className={clsx("rounded-card bg-white px-4 py-3.5", className)}>
      <figcaption>
        <span className="block text-[13px] font-medium text-fg-2">{label}</span>
        <span className="block text-xs text-fg-3">{hint}</span>
      </figcaption>
      <p className="mt-2 flex items-baseline gap-2">
        <span className="tnum text-2xl font-semibold tracking-[-0.01em]">{amount(values[at], unit)}</span>
        <span className="tnum text-[13px] text-fg-3">
          {active === null || active === last ? `this week · ${amount(values[last - 1] ?? 0, unit)} last week` : `week of ${weekLabel(weeks[at].start)}`}
        </span>
      </p>
      <div
        role="img"
        aria-label={`${label} by week. This week ${amount(values[last], unit)}, last week ${amount(values[last - 1] ?? 0, unit)}. Highest ${amount(Math.max(...values), unit)}.`}
        className={clsx("mt-2 flex h-24 touch-pan-y items-end border-b border-line", weeks.length > 30 ? "gap-px" : "gap-[3px]")}
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={clear}
        onPointerCancel={clear}
      >
        {values.map((v, i) => (
          <span
            key={weeks[i].start}
            className={clsx("min-w-0 flex-1", weeks.length > 30 ? "rounded-t-[2px]" : "rounded-t", !v ? "bg-line" : i === at ? "bg-iris" : "bg-indigo-200")}
            style={{ height: v ? `${Math.max(3, (v / max) * 100)}%` : 2 }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-fg-3">
        <span>{weekLabel(weeks[0].start)}</span>
        <span>This week</span>
      </div>
    </figure>
  );
}
