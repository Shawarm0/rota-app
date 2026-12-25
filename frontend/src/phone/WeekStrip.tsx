import { useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";
import { haptic } from "../lib/appBridge";
import { reducedMotion } from "../lib/platform";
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

// How far past the edges the next week starts, so the two don't touch while they move
const GAP = 16;

// Seven days in a row, as at the top of the iPhone's Calendar: tap a day, or swipe for other weeks. The
// weeks either side are really there, so they follow the finger and carry on when it lets go.
export function WeekStrip({ monday, selected, onSelect, onWeek, mark, label = "Week" }: WeekStripProps) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; dx: number; active: boolean; lastX: number; lastAt: number; speed: number } | null>(null);
  const swallowClick = useRef(false);
  const settling = useRef<{ step: number; timer: number } | null>(null);

  const place = (x: string, ms = 0) => {
    const el = track.current;
    if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.32, 0.72, 0, 1)` : "none";
    el.style.transform = x;
  };

  // A week still sliding in moves on from the week showing when it lands, not from when it was swiped
  const latestOnWeek = useRef(onWeek);
  useLayoutEffect(() => {
    latestOnWeek.current = onWeek;
  });

  const cancel = () => {
    const s = settling.current;
    settling.current = null;
    window.clearTimeout(s?.timer);
    return s;
  };

  // The week moved on: what slid in is now the middle one, so the track goes back without being seen to.
  // If something else moved it (Today, say), that wins over a week still sliding in.
  const week = toDateString(monday);
  useLayoutEffect(() => {
    cancel();
    place("");
  }, [week]);
  // The same for a day picked elsewhere in this week
  const day = selected && toDateString(selected);
  useLayoutEffect(() => {
    if (cancel()) place("", 280);
  }, [day]);

  const finish = () => {
    const s = cancel();
    // Straight away, so another step taken now starts from the new week
    if (s) flushSync(() => latestOnWeek.current(s.step));
  };
  const step = (n: number, ms = 300) => {
    finish();
    haptic("selection");
    if (reducedMotion()) return onWeek(n);
    // Has the browser see where the track is now, so the slide starts from there
    void track.current?.offsetWidth;
    place(`translate3d(calc(${-n * 100}% - ${n * GAP}px), 0, 0)`, ms);
    settling.current = { step: n, timer: window.setTimeout(finish, ms) };
  };
  useLayoutEffect(() => () => void cancel(), []);

  const release = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.active) return;
    const width = track.current?.clientWidth ?? 360;
    const speed = e.timeStamp - d.lastAt > 80 ? 0 : d.speed;
    const flung = Math.abs(speed) > 0.3 && Math.sign(speed) === Math.sign(d.dx);
    if (e.type !== "pointercancel" && (flung || Math.abs(d.dx) > width / 2)) {
      // Carries on at about the speed it was thrown
      const ms = flung ? Math.min(Math.max((width - Math.abs(d.dx)) / Math.abs(speed), 180), 340) : 300;
      step(d.dx < 0 ? 1 : -1, ms);
    } else place("", 280);
  };

  return (
    <div
      role="group"
      aria-label={label}
      className="relative -mx-4 select-none overflow-hidden px-4 [touch-action:pan-y]"
      onPointerDown={(e) => {
        finish();
        swallowClick.current = false;
        drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0, active: false, lastX: e.clientX, lastAt: e.timeStamp, speed: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x;
        if (!d.active) {
          if (Math.abs(dx) < 6) return;
          if (Math.abs(e.clientY - d.y) > Math.abs(dx)) {
            drag.current = null;
            return;
          }
          d.active = true;
          d.x = e.clientX;
          swallowClick.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
        const gap = e.timeStamp - d.lastAt;
        if (gap > 0) d.speed = 0.6 * ((e.clientX - d.lastX) / gap) + 0.4 * d.speed;
        d.lastX = e.clientX;
        d.lastAt = e.timeStamp;
        d.dx = e.clientX - d.x;
        place(`translate3d(${d.dx}px, 0, 0)`);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onClickCapture={(e) => {
        // The end of a swipe isn't a tap on a day
        if (!swallowClick.current) return;
        swallowClick.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      {/* For keyboards and screen readers: the swipe as buttons */}
      <button type="button" onClick={() => step(-1)} className="sr-only focus:not-sr-only focus:absolute focus:left-0 focus:top-0 focus:z-10 focus:rounded focus:bg-white focus:px-2 focus:text-sm">
        Previous week
      </button>
      <div ref={track} className="relative">
        {[-1, 0, 1].map((n) => {
          const start = addDays(monday, n * 7);
          return (
            <div
              key={toDateString(start)}
              inert={n !== 0}
              aria-hidden={n !== 0 || undefined}
              className={clsx("tnum grid grid-cols-7 gap-1", n !== 0 && "absolute inset-0")}
              style={n ? { transform: `translateX(calc(${n * 100}% + ${n * GAP}px))` } : undefined}
            >
              {Array.from({ length: 7 }, (_, i) => (
                <Day
                  key={i}
                  day={addDays(start, i)}
                  // The same weekday stays picked from week to week, so the ones either side show it too
                  selected={!!selected && isSameDay(addDays(start, i), addDays(selected, n * 7))}
                  mark={mark?.(addDays(start, i)) ?? null}
                  onSelect={onSelect}
                />
              ))}
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => step(1)} className="sr-only focus:not-sr-only focus:absolute focus:right-0 focus:top-0 focus:z-10 focus:rounded focus:bg-white focus:px-2 focus:text-sm">
        Next week
      </button>
    </div>
  );
}

function Day({ day, selected, mark, onSelect }: { day: Date; selected: boolean; mark: DayMark; onSelect: (day: Date) => void }) {
  const isToday = isSameDay(day, new Date());
  return (
    <button
      type="button"
      onClick={() => {
        if (!selected) haptic("selection");
        onSelect(day);
      }}
      aria-pressed={selected}
      aria-label={`${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${mark === "dot" ? ", working" : mark === "alert" ? ", needs you" : ""}`}
      className={clsx("flex flex-col items-center rounded-[12px] py-1.5 transition-colors", selected ? "bg-ink text-white" : "text-fg active:bg-line-soft")}
    >
      <span className={clsx("text-[11px] font-medium", selected ? "text-white/70" : isToday ? "text-iris" : "text-fg-3")}>
        {day.toLocaleDateString("en-GB", { weekday: "narrow" })}
      </span>
      <span className={clsx("text-[18px] font-semibold leading-6", !selected && isToday && "text-iris")}>{day.getDate()}</span>
      <span className={clsx("mt-0.5 h-[5px] w-[5px] rounded-full", !mark ? "bg-transparent" : mark === "alert" ? "bg-bad" : selected ? "bg-iris-light" : "bg-iris")} />
    </button>
  );
}
