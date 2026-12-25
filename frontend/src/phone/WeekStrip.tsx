import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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

// Between one week and the next, so the two don't touch while they move
const GAP = 16;
// Weeks to swipe through either side of the one it opened on: two years
const REACH = 104;

// Rounded, as the clocks changing makes some weeks an hour longer or shorter
const weeksBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / (7 * 86_400_000));

// Seven days in a row, as at the top of the iPhone's Calendar: tap a day, or swipe for other weeks.
//
// The weeks are side by side in a row the phone itself scrolls, stopping at each one. Moving them from here
// as the finger moves can't keep up: a page's own code is slowed to 30 frames a second in Low Power Mode.
// Only the weeks near the one showing have anything in them.
export function WeekStrip({ monday, selected, onSelect, onWeek, mark, label = "Week" }: WeekStripProps) {
  const [middle, setMiddle] = useState(monday);
  const offset = weeksBetween(middle, monday);
  // Further than it reaches (a date picked elsewhere): starts again around there
  if (Math.abs(offset) > REACH) setMiddle(monday);
  const current = offset + REACH;

  const row = useRef<HTMLDivElement>(null);
  // The week showing most while it moves
  const [passing, setPassing] = useState(current);
  const state = useRef({ week: current, touching: false, goingTo: null as number | null, own: false });
  const settled = useRef(0);
  const stopped = useRef(() => {});
  const hold = useRef(() => {});

  const latest = useRef({ onWeek, current });
  useLayoutEffect(() => {
    latest.current = { onWeek, current };
  });

  const position = () => {
    const el = row.current;
    const pitch = (el?.firstElementChild?.clientWidth ?? 0) + GAP;
    return el && pitch > GAP ? el.scrollLeft / pitch : state.current.week;
  };
  const scrollToWeek = useCallback((index: number, smooth = false) => {
    const el = row.current;
    if (!el) return;
    state.current.goingTo = index;
    const left = () => index * ((el.firstElementChild?.clientWidth ?? 0) + GAP);
    el.scrollTo({ left: left(), behavior: smooth ? "smooth" : "instant" });
    // A swipe still finishing can carry on over the top of this. It's put back as it moves, and once more
    // when everything has stopped.
    hold.current = () => {
      if (!smooth && Math.abs(el.scrollLeft - left()) > 2) el.scrollTo({ left: left(), behavior: "instant" });
    };
    const check = () => {
      if (state.current.goingTo !== index) return;
      if (Math.abs(el.scrollLeft - left()) < 2) state.current.goingTo = null;
      else scrollToWeek(index);
    };
    stopped.current = check;
    window.clearTimeout(settled.current);
    settled.current = window.setTimeout(check, 200);
  }, []);

  // Tells the page which week it's on now
  const change = (index: number) => {
    const by = index - latest.current.current;
    if (!by) return;
    state.current.week = index;
    state.current.own = true;
    // Straight away, so another swipe or press starts from the new week
    flushSync(() => latest.current.onWeek(by));
    state.current.own = false;
  };

  // The week or day was changed from outside (Today, say): that wins over a swipe still finishing
  const week = toDateString(monday);
  const day = selected && toDateString(selected);
  useLayoutEffect(() => {
    if (state.current.own) return;
    state.current.week = current;
    if (Math.abs(position() - current) > 0.01) scrollToWeek(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, day, middle]);

  // Turned sideways, or resized: still on the same week
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (!state.current.touching && Math.abs(position() - state.current.week) > 0.01 && state.current.goingTo === null) scrollToWeek(state.current.week);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.clearTimeout(settled.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onScroll = () => {
    const s = state.current;
    const at = position();
    const nearest = Math.min(Math.max(Math.round(at), 0), 2 * REACH);
    setPassing(nearest);
    window.clearTimeout(settled.current);
    if (s.goingTo !== null) {
      hold.current();
      settled.current = window.setTimeout(stopped.current, 200);
      return;
    }
    if (s.touching) return;
    // Let go, and nearly there: the page changes now rather than once it has completely stopped
    const arrive = () => {
      if (nearest === s.week) return;
      haptic("selection");
      change(nearest);
    };
    if (Math.abs(at - nearest) < 0.3) arrive();
    else settled.current = window.setTimeout(arrive, 150);
  };

  const step = (n: number) => {
    const to = state.current.week + n;
    if (to < 0 || to > 2 * REACH) return;
    haptic("selection");
    change(to);
    scrollToWeek(to, !reducedMotion());
  };

  const letGo = () => {
    state.current.touching = false;
    // Held still between two weeks and let go, or put back where it was
    onScroll();
  };

  return (
    <div role="group" aria-label={label} className="relative -mx-4 select-none">
      {/* For keyboards and screen readers: the swipe as buttons */}
      <button type="button" onClick={() => step(-1)} className="sr-only focus:not-sr-only focus:absolute focus:left-0 focus:top-0 focus:z-10 focus:rounded focus:bg-white focus:px-2 focus:text-sm">
        Previous week
      </button>
      <div
        ref={row}
        onScroll={onScroll}
        onTouchStart={() => {
          state.current.touching = true;
          state.current.goingTo = null;
        }}
        onTouchEnd={letGo}
        onTouchCancel={letGo}
        className="flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-px-4 px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ gap: GAP }}
      >
        {Array.from({ length: 2 * REACH + 1 }, (_, i) => {
          const near = Math.abs(i - passing) <= 2 || Math.abs(i - current) <= 1;
          const start = near ? addDays(middle, (i - REACH) * 7) : null;
          return (
            <div key={i} inert={i !== current} aria-hidden={i !== current || undefined} className="tnum grid w-full flex-shrink-0 snap-start snap-always grid-cols-7 gap-1">
              {start &&
                Array.from({ length: 7 }, (_, d) => (
                  <Day
                    key={d}
                    day={addDays(start, d)}
                    // The same weekday stays picked from week to week, so the ones either side show it too
                    selected={!!selected && isSameDay(addDays(start, d), addDays(selected, (i - current) * 7))}
                    mark={mark?.(addDays(start, d)) ?? null}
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
