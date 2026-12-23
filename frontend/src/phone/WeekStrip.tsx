import { useRef, useState } from "react";
import clsx from "clsx";
import { addDays, isSameDay, toDateString } from "../lib/dateUtils";

// A day's mark under its number: something on (a shift), or something needing attention
export type DayMark = "dot" | "alert" | null;

interface WeekStripProps {
  monday: Date;
  selected: Date | null;
  onSelect: (day: Date) => void;
  // Swiped to the week before (-1) or after (1)
  onWeek: (step: number) => void;
  mark?: (day: Date) => DayMark;
  label?: string;
}

// Seven days in a row, as at the top of the iPhone's Calendar: tap a day, swipe for other weeks
export function WeekStrip({ monday, selected, onSelect, onWeek, mark, label = "Week" }: WeekStripProps) {
  const today = new Date();
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const moved = useRef(false);
  const [slide, setSlide] = useState<"" | "next" | "prev">("");

  const step = (n: number) => {
    setSlide(n > 0 ? "next" : "prev");
    onWeek(n);
    window.setTimeout(() => setSlide(""), 220);
  };

  return (
    <div
      role="group"
      aria-label={label}
      className="relative select-none [touch-action:pan-y]"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        moved.current = false;
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || s.id !== e.pointerId) return;
        const dx = e.clientX - s.x;
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - s.y)) moved.current = true;
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (!s || s.id !== e.pointerId) return;
        const dx = e.clientX - s.x;
        if (moved.current && Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
      }}
      onClickCapture={(e) => {
        // The end of a swipe isn't a tap on a day
        if (moved.current) {
          e.stopPropagation();
          e.preventDefault();
          moved.current = false;
        }
      }}
    >
      {/* For keyboards and screen readers: the swipe as buttons */}
      <button type="button" onClick={() => step(-1)} className="sr-only focus:not-sr-only focus:absolute focus:-top-8 focus:left-0 focus:rounded focus:bg-white focus:px-2 focus:text-sm">
        Previous week
      </button>
      <div className={clsx("tnum grid grid-cols-7 gap-1", slide === "next" && "animate-week-next", slide === "prev" && "animate-week-prev")}>
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(monday, i);
          const isSelected = !!selected && isSameDay(d, selected);
          const isToday = isSameDay(d, today);
          const m = mark?.(d) ?? null;
          return (
            <button
              key={toDateString(d)}
              type="button"
              onClick={() => onSelect(d)}
              aria-pressed={isSelected}
              aria-label={`${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${m === "dot" ? ", working" : m === "alert" ? ", needs you" : ""}`}
              className={clsx(
                "flex flex-col items-center rounded-[12px] py-1.5 transition-colors",
                isSelected ? "bg-ink text-white" : "text-fg active:bg-line-soft",
              )}
            >
              <span className={clsx("text-[11px] font-medium", isSelected ? "text-white/70" : isToday ? "text-iris" : "text-fg-3")}>
                {d.toLocaleDateString("en-GB", { weekday: "narrow" })}
              </span>
              <span className={clsx("text-[18px] font-semibold leading-6", !isSelected && isToday && "text-iris")}>{d.getDate()}</span>
              <span
                className={clsx(
                  "mt-0.5 h-[5px] w-[5px] rounded-full",
                  !m ? "bg-transparent" : m === "alert" ? "bg-bad" : isSelected ? "bg-iris-light" : "bg-iris",
                )}
              />
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => step(1)} className="sr-only focus:not-sr-only focus:absolute focus:-top-8 focus:right-0 focus:rounded focus:bg-white focus:px-2 focus:text-sm">
        Next week
      </button>
    </div>
  );
}
