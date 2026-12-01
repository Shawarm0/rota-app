import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import clsx from "clsx";
import { fitHours } from "./fitHours";

export interface TimelineBar {
  id: string;
  // Hours from midnight; an end past 24 runs into the next morning
  start: number;
  end: number;
  startTime: string;
  endTime: string;
  className?: string;
  style?: CSSProperties;
  // Shown before the times, e.g. "+" for an additional shift
  prefix?: ReactNode;
  // Shown after the times when there's room, e.g. "Open shift"
  suffix?: string;
  // Full description for the tooltip and screen readers
  title: string;
  onClick?: () => void;
}

export interface TimelineRow {
  id: string;
  label: ReactNode;
  bars: TimelineBar[];
}

export interface TimelineSection {
  id: string;
  header?: ReactNode;
  rows: TimelineRow[];
}

// Tracks an element's width so the timeline can fit itself to the space it has
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const hourLabel = (h: number) => `${String(Math.floor(h) % 24).padStart(2, "0")}:00`;

// Shifts across the day, one row per person. The hour scale fits the shifts and the width it's given, and
// each bar shows as much of its times as fits.
export function ShiftTimeline({ sections, now }: { sections: TimelineSection[]; now?: number | null }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const bars = sections.flatMap((s) => s.rows.flatMap((r) => r.bars));
  const { lo, hi } = fitHours(bars, now);
  const span = hi - lo;
  const labelW = width > 0 && width < 520 ? 132 : width < 760 ? 164 : 200;
  const trackW = Math.max((width || 900) - labelW, 1);
  const pxPerHour = trackW / span;
  // Hour marks at least ~56px apart: every 1, 2, 3, 4 or 6 hours
  const step = [1, 2, 3, 4, 6].find((s) => s * pxPerHour >= 56) ?? 6;
  const pct = (h: number) => ((Math.min(Math.max(h, lo), hi) - lo) / span) * 100;
  const showNow = now != null && now >= lo && now <= hi;

  const ticks: number[] = [];
  for (let h = Math.ceil(lo / step) * step; h <= hi; h += step) ticks.push(h);
  // Leave room for the current-time label
  const tickLabels = ticks.filter((h) => !showNow || Math.abs(h - now!) * pxPerHour > 46);
  const nowLabel =
    now != null ? `${String(Math.floor(now) % 24).padStart(2, "0")}:${String(Math.round((now % 1) * 60)).padStart(2, "0")}` : "";

  // As much of the times as fits the bar
  const barText = (b: TimelineBar) => {
    const px = (b.end - b.start) * pxPerHour;
    if (px >= 150 && b.suffix) return { times: `${b.startTime} – ${b.endTime}`, suffix: b.suffix };
    if (px >= 100) return { times: `${b.startTime} – ${b.endTime}` };
    if (px >= 84) return { times: `${b.startTime}–${b.endTime}` };
    if (px >= 46) return { times: b.startTime };
    return { times: "" };
  };

  return (
    <div ref={ref} className="relative">
      {/* Hour scale, with room above the rows for the current-time label */}
      <div className="relative h-9" style={{ marginLeft: labelW }}>
        {tickLabels.map((h) => (
          <span
            key={h}
            className={clsx(
              "tnum absolute bottom-2 text-[11.5px] text-fg-3",
              h === lo ? "translate-x-0" : h === hi ? "-translate-x-full" : "-translate-x-1/2",
            )}
            style={{ left: `${pct(h)}%` }}
          >
            {hourLabel(h)}
          </span>
        ))}
        {showNow && (
          <span
            className="tnum absolute bottom-1.5 z-[3] -translate-x-1/2 rounded-md bg-[#f04438] px-1.5 text-[11px] font-semibold leading-[18px] text-white"
            style={{ left: `${pct(now!)}%` }}
          >
            {nowLabel}
          </span>
        )}
      </div>

      <div className="relative">
        {/* Hour lines and the current time sit behind the bars */}
        <div className="pointer-events-none absolute inset-y-0 right-0" style={{ left: labelW }} aria-hidden="true">
          {ticks.map((h) => (
            <span key={h} className="absolute inset-y-0 w-px bg-line-soft" style={{ left: `${pct(h)}%` }} />
          ))}
          {showNow && <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#f04438]/80" style={{ left: `${pct(now!)}%` }} />}
        </div>

        {sections.map((section) => (
          <section key={section.id}>
            {section.header && <div className="relative z-[1] bg-white pb-1.5 pt-3 first:pt-0">{section.header}</div>}
            {section.rows.map((row) => (
              <div key={row.id} className="relative flex h-11 items-center border-t border-line-soft first:border-t-0">
                <div className="flex min-w-0 flex-shrink-0 items-center gap-2.5 pr-3" style={{ width: labelW }}>
                  {row.label}
                </div>
                <div className="relative h-8 flex-1">
                  {row.bars.map((b) => {
                    const text = barText(b);
                    const Tag = b.onClick ? "button" : "div";
                    return (
                      <Tag
                        key={b.id}
                        {...(b.onClick ? { type: "button" as const, onClick: b.onClick, "aria-label": `${b.title}. Edit shift` } : { role: "img", "aria-label": b.title })}
                        title={b.title}
                        className={clsx(
                          "tnum absolute inset-y-0 z-[1] flex items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-lg px-2 text-left text-xs font-semibold",
                          b.className,
                          b.onClick && "cursor-pointer transition-[filter,box-shadow] hover:shadow-card hover:brightness-[0.96]",
                        )}
                        style={{ ...b.style, left: `${pct(b.start)}%`, width: `calc(${pct(b.end) - pct(b.start)}% - 2px)` }}
                      >
                        {text.times && b.prefix}
                        {text.times}
                        {text.suffix && <span className="font-medium opacity-80">· {text.suffix}</span>}
                      </Tag>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
