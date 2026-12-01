import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";
import { Popover } from "./Popover";
import { fieldClass } from "./styles";
import { addDays, formatFieldDate, fromDateString, getMonday, isSameDay, toDateString } from "../../lib/dateUtils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface CalendarGridProps {
  month: Date;
  onMonthChange: (month: Date) => void;
  // A single day, or the two ends of a range
  start?: string | null;
  end?: string | null;
  onPick: (date: string) => void;
  isDisabled?: (d: Date) => boolean;
  // A small dot under days with something on, e.g. shifts a holiday would cover
  marked?: (d: Date) => boolean;
  // While choosing the end of a range, show it stretching to the hovered day
  onHover?: (date: string | null) => void;
  hover?: string | null;
  autoFocus?: boolean;
}

// A Monday-first month of days with arrow-key navigation, shared by the date field and the holiday range picker
export function CalendarGrid({ month, onMonthChange, start, end, onPick, isDisabled, marked, onHover, hover, autoFocus }: CalendarGridProps) {
  const today = new Date();
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const gridStart = getMonday(first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  // Drop a trailing week that's all next month
  const shown = days.slice(0, days[35].getMonth() !== month.getMonth() ? 35 : 42);
  const [focus, setFocus] = useState<Date>(() => (start ? fromDateString(start) : today));
  const gridRef = useRef<HTMLDivElement>(null);
  const keyNav = useRef(false);

  // Keep the focusable day inside the month on screen
  const focusInMonth = focus.getMonth() === month.getMonth() && focus.getFullYear() === month.getFullYear();
  const tabDay = focusInMonth ? focus : start && fromDateString(start).getMonth() === month.getMonth() ? fromDateString(start) : first;

  useEffect(() => {
    if (!keyNav.current) return;
    keyNav.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
  }, [focus, month]);

  useEffect(() => {
    if (autoFocus) gridRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus({ preventScroll: true });
    // Only when the calendar first opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lo = start && (end || hover) ? (start < (end || hover)! ? start : (end || hover)!) : start;
  const hi = start && (end || hover) ? (start < (end || hover)! ? (end || hover)! : start) : start;

  const onKeyDown = (e: React.KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next: Date | null = null;
    if (e.key in steps) next = addDays(tabDay, steps[e.key]);
    else if (e.key === "PageUp") next = new Date(tabDay.getFullYear(), tabDay.getMonth() - 1, Math.min(tabDay.getDate(), 28));
    else if (e.key === "PageDown") next = new Date(tabDay.getFullYear(), tabDay.getMonth() + 1, Math.min(tabDay.getDate(), 28));
    else if (e.key === "Home") next = getMonday(tabDay);
    else if (e.key === "End") next = addDays(getMonday(tabDay), 6);
    if (!next) return;
    e.preventDefault();
    keyNav.current = true;
    setFocus(next);
    if (next.getMonth() !== month.getMonth() || next.getFullYear() !== month.getFullYear()) {
      onMonthChange(new Date(next.getFullYear(), next.getMonth(), 1));
    }
  };

  const navBtn = "flex h-8 w-8 items-center justify-center rounded-lg text-fg-2 hover:bg-line-soft hover:text-fg";
  return (
    <div className="w-[284px] select-none">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className={navBtn} aria-label="Previous month" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-semibold" aria-live="polite">
          {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </div>
        <button type="button" className={navBtn} aria-label="Next month" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-fg-3" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">{w.slice(0, 2)}</div>
        ))}
      </div>
      <div ref={gridRef} role="grid" className="tnum grid grid-cols-7 gap-y-0.5" onKeyDown={onKeyDown} onMouseLeave={() => onHover?.(null)}>
        {shown.map((d) => {
          const ds = toDateString(d);
          const outside = d.getMonth() !== month.getMonth();
          const disabled = isDisabled?.(d) ?? false;
          const isEnd = ds === lo || ds === hi;
          const inRange = !!lo && !!hi && ds > lo && ds < hi;
          const isToday = isSameDay(d, today);
          return (
            <div
              key={ds}
              role="gridcell"
              className={clsx(
                "relative flex justify-center",
                inRange && "bg-iris-soft",
                ds === lo && hi && lo !== hi && "bg-gradient-to-r from-transparent from-50% to-iris-soft to-50%",
                ds === hi && lo && lo !== hi && "bg-gradient-to-l from-transparent from-50% to-iris-soft to-50%",
              )}
            >
              <button
                type="button"
                tabIndex={isSameDay(d, tabDay) ? 0 : -1}
                disabled={disabled}
                aria-pressed={isEnd}
                aria-label={d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                onClick={() => {
                  setFocus(d);
                  onPick(ds);
                }}
                onMouseEnter={() => onHover?.(ds)}
                className={clsx(
                  "relative flex h-9 w-9 flex-col items-center justify-center rounded-full text-[13px] transition-colors",
                  isEnd
                    ? "bg-iris font-semibold text-white"
                    : disabled
                      ? "cursor-not-allowed text-fg-3/40"
                      : outside
                        ? "text-fg-3/70 hover:bg-line-soft"
                        : "text-fg hover:bg-line-soft",
                  isToday && !isEnd && "font-semibold text-iris",
                )}
              >
                {d.getDate()}
                {marked?.(d) && (
                  <span className={clsx("absolute bottom-1 h-1 w-1 rounded-full", isEnd ? "bg-white" : "bg-warn-line")} aria-hidden="true" />
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface QuickPick {
  label: string;
  date: Date;
}

function defaultQuickPicks(isDisabled?: (d: Date) => boolean): QuickPick[] {
  const today = new Date();
  const nextMon = addDays(getMonday(today), 7);
  const picks = [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
    { label: "Next Mon", date: nextMon },
  ];
  if (!isDisabled) return picks;
  // e.g. Mondays only: offer this week's and the next two
  const mondays = [getMonday(today), nextMon, addDays(nextMon, 7)];
  const labels = ["This week", "Next week", "In 2 weeks"];
  const allowed = picks.filter((p) => !isDisabled(p.date));
  return allowed.length >= 2 ? allowed : mondays.map((date, i) => ({ label: labels[i], date })).filter((p) => !isDisabled(p.date));
}

interface DateFieldProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  min?: string;
  max?: string;
  isDisabled?: (d: Date) => boolean;
  placeholder?: string;
  wrapperClassName?: string;
  compact?: boolean;
  hint?: string;
}

// A date in UK order ("Tue 1 Dec 2026") with a calendar and quick picks, instead of the browser's own field
export function DateField({ id, label, value, onChange, error, min, max, isDisabled, placeholder = "Pick a date", wrapperClassName, compact, hint }: DateFieldProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const [month, setMonth] = useState(() => (value ? fromDateString(value) : new Date()));

  const disabled = (d: Date) => {
    const ds = toDateString(d);
    return (!!min && ds < min) || (!!max && ds > max) || (isDisabled?.(d) ?? false);
  };

  const openPicker = () => {
    setMonth(value ? fromDateString(value) : new Date());
    setOpen(true);
  };
  const pick = (ds: string) => {
    onChange(ds);
    setOpen(false);
    anchor.current?.focus();
  };

  return (
    <div className={clsx("min-w-0 space-y-1.5", wrapperClassName)}>
      {label && (
        <label htmlFor={fieldId} className="block text-[13px] font-medium text-fg-2">
          {label}
        </label>
      )}
      <button
        ref={anchor}
        id={fieldId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={error ? true : undefined}
        onClick={() => (open ? setOpen(false) : openPicker())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            openPicker();
          }
        }}
        className={clsx(
          fieldClass,
          "tnum flex items-center justify-between gap-2 text-left",
          compact && "h-9 text-[13px]",
          error ? "border-red-300" : "border-line-strong",
          open && "border-iris ring-[3px] ring-iris-tint",
        )}
      >
        <span className={clsx("truncate", !value && "text-fg-3")}>{value ? formatFieldDate(value) : placeholder}</span>
        <CalendarDays className="h-4 w-4 flex-shrink-0 text-fg-3" />
      </button>
      {hint && !error && <p className="text-[12px] text-fg-3">{hint}</p>}
      {error && <p className="text-[13px] text-bad">{error}</p>}
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} label={label || "Choose a date"} className="p-3">
        <CalendarGrid month={month} onMonthChange={setMonth} start={value || null} onPick={pick} isDisabled={disabled} autoFocus />
        <div className="mt-2 flex gap-1.5 border-t border-line-soft pt-2.5">
          {defaultQuickPicks(isDisabled)
            .filter((p) => !disabled(p.date))
            .map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => pick(toDateString(p.date))}
                className="flex-1 rounded-lg border border-line px-2 py-1.5 text-[12px] font-medium text-fg-2 hover:border-line-strong hover:bg-canvas hover:text-fg"
              >
                {p.label}
              </button>
            ))}
        </div>
      </Popover>
    </div>
  );
}

interface DateRangeCalendarProps {
  start: string | null;
  end: string | null;
  onChange: (start: string | null, end: string | null) => void;
  min?: string;
  marked?: (d: Date) => boolean;
}

// Pick a first and last day on one calendar; a second tap before the first swaps them
export function DateRangeCalendar({ start, end, onChange, min, marked }: DateRangeCalendarProps) {
  const [month, setMonth] = useState(() => (start ? fromDateString(start) : new Date()));
  const [hover, setHover] = useState<string | null>(null);
  const pick = (ds: string) => {
    if (!start || end) {
      onChange(ds, null);
      return;
    }
    if (ds < start) onChange(ds, start);
    else onChange(start, ds);
  };
  return (
    <CalendarGrid
      month={month}
      onMonthChange={setMonth}
      start={start}
      end={end}
      hover={start && !end ? hover : null}
      onHover={setHover}
      onPick={pick}
      isDisabled={(d) => !!min && toDateString(d) < min}
      marked={marked}
    />
  );
}
