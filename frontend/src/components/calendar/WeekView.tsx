import { Fragment } from "react";
import clsx from "clsx";
import { Plus } from "lucide-react";
import type { HolidayRequest, Shift } from "../../types";
import { formatDuration } from "../../lib/time";
import { isSameDay, toDateString } from "../../lib/dateUtils";
import { blockLook, groupByStore, holidaysOn, isOpen, peopleCount, personName, shiftStore, shiftsOn, statusNote, workedHours } from "./calendarUtils";

export interface WeekViewProps {
  days: Date[];
  shifts: Shift[];
  holidays: HolidayRequest[];
  isManager: boolean;
  colorOf: (s: Shift) => string;
  canEdit: (s: Shift) => boolean;
  onEdit: (s: Shift) => void;
  onOpenDay: (day: Date) => void;
  showStore: boolean;
  today?: Date;
  // Managers: add a shift on that day
  onAdd?: (day: Date) => void;
}

const dayName = (day: Date) => day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

function HolidayChips({ holidays }: { holidays: HolidayRequest[] }) {
  return (
    <>
      {holidays.map((h) => (
        <span
          key={h.id}
          title={h.reason ?? undefined}
          className={clsx(
            "truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium",
            h.status === "APPROVED" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn-ink",
          )}
        >
          {h.user?.firstName ?? "Holiday"} {h.status === "APPROVED" ? "off" : "requested"}
        </span>
      ))}
    </>
  );
}

// A shift as a small card: times first, then who (or where, for your own shifts)
function ShiftCard({ s, color, isManager, editable, onEdit }: { s: Shift; color: string; isManager: boolean; editable: boolean; onEdit: () => void }) {
  const look = blockLook(s, color);
  const note = statusNote(s);
  const who = isManager ? personName(s) : shiftStore(s) || "Your shift";
  return (
    <button
      type="button"
      disabled={!editable}
      onClick={onEdit}
      title={s.notes ?? undefined}
      aria-label={`${who}, ${s.startTime} to ${s.endTime}${note ? `, ${note.toLowerCase()}` : ""}${editable ? ". Edit shift" : ""}`}
      className={clsx(
        "w-full rounded-lg px-2 py-1.5 text-left transition-[filter,box-shadow]",
        look.className,
        editable ? "cursor-pointer hover:brightness-[0.97] hover:shadow-card" : "cursor-default",
      )}
      style={look.style}
    >
      <span className="tnum block text-[12.5px] font-semibold leading-4">
        {s.startTime} – {s.endTime}
      </span>
      <span className="flex items-center gap-1.5 text-xs leading-4">
        {!isOpen(s) && isManager && <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />}
        <span className="truncate">{isOpen(s) ? "Open shift" : who}</span>
      </span>
      {note && !isOpen(s) && <span className="block truncate text-[11px] leading-[14px] text-fg-3">{note}</span>}
    </button>
  );
}

// A week: a column per day on larger screens, a day-by-day list on phones
export function WeekView({ days, shifts, holidays, isManager, colorOf, canEdit, onEdit, onOpenDay, showStore, today = new Date(), onAdd }: WeekViewProps) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <div className="grid min-w-[860px] grid-cols-7 divide-x divide-line-soft">
          {days.map((day) => {
            const dayShifts = shiftsOn(shifts, day);
            const dayHolidays = holidaysOn(holidays, day);
            const isToday = isSameDay(day, today);
            const weekend = day.getDay() === 0 || day.getDay() === 6;
            return (
              <div key={toDateString(day)} className={clsx("group relative flex min-w-0 flex-col", isToday ? "bg-iris-soft/30" : weekend && "bg-gray-50/70")}>
                {/* Managers: + in the corner adds a shift on that day (on hover; always on touch screens) */}
                {onAdd && (
                  <button
                    type="button"
                    onClick={() => onAdd(day)}
                    aria-label={`Add a shift on ${dayName(day)}`}
                    title="Add a shift on this day"
                    className="absolute right-1.5 top-1.5 z-[1] flex h-6 w-6 items-center justify-center rounded-md border border-line bg-white text-fg-2 opacity-0 shadow-card transition-opacity hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenDay(day)}
                  className="border-b border-line px-2.5 py-2.5 text-left transition-colors hover:bg-line-soft/60"
                  aria-label={`Open ${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
                >
                  <span className={clsx("block text-xs", isToday ? "font-semibold text-iris" : "text-fg-3")}>
                    {day.toLocaleDateString("en-GB", { weekday: "short" })}
                  </span>
                  <span className="flex items-center justify-between gap-1">
                    <span
                      className={clsx(
                        "tnum flex h-7 min-w-7 items-center justify-center rounded-full text-[17px] font-semibold",
                        isToday && "bg-ink px-1.5 text-white",
                      )}
                    >
                      {day.getDate()}
                    </span>
                    {workedHours(dayShifts) > 0 && (
                      <span className="tnum truncate text-xs text-fg-3">
                        {isManager ? `${peopleCount(dayShifts)} on · ` : ""}
                        {formatDuration(workedHours(dayShifts))}
                      </span>
                    )}
                  </span>
                </button>
                <div className="flex min-h-[420px] flex-col items-stretch gap-1.5 p-1.5">
                  {dayHolidays.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <HolidayChips holidays={dayHolidays} />
                    </div>
                  )}
                  {(showStore ? groupByStore(dayShifts) : [{ store: "", shifts: dayShifts }]).map((g) => (
                    <Fragment key={g.store || "none"}>
                      {showStore && <div className="truncate px-1 pt-1 text-[11px] font-semibold text-fg-3">{g.store || "No store"}</div>}
                      {g.shifts.map((s) => (
                        <ShiftCard key={s.id} s={s} color={colorOf(s)} isManager={isManager} editable={canEdit(s)} onEdit={() => onEdit(s)} />
                      ))}
                    </Fragment>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Phones: one section per day */}
      <div className="md:hidden">
        {days.map((day) => {
          const dayShifts = shiftsOn(shifts, day);
          const dayHolidays = holidaysOn(holidays, day);
          const isToday = isSameDay(day, today);
          return (
            <section key={toDateString(day)} className="border-b border-line-soft last:border-b-0">
              <button type="button" onClick={() => onOpenDay(day)} className="flex w-full items-center gap-3 px-4 pb-2 pt-3 text-left">
                <span
                  className={clsx(
                    "tnum flex w-10 flex-shrink-0 flex-col items-center rounded-[10px] py-0.5",
                    isToday ? "bg-ink text-white" : "bg-canvas text-fg",
                  )}
                >
                  <span className={clsx("text-[10px] font-semibold uppercase tracking-[0.04em]", isToday ? "text-white/75" : "text-fg-3")}>
                    {day.toLocaleDateString("en-GB", { weekday: "short" })}
                  </span>
                  <span className="text-base font-semibold leading-5">{day.getDate()}</span>
                </span>
                <span className="tnum flex-1 text-[13px] text-fg-3">
                  {dayShifts.length === 0
                    ? "No shifts"
                    : `${dayShifts.length} ${dayShifts.length === 1 ? "shift" : "shifts"}${isManager ? ` · ${peopleCount(dayShifts)} on` : ""} · ${formatDuration(workedHours(dayShifts))}`}
                </span>
              </button>
              {(dayHolidays.length > 0 || dayShifts.length > 0 || onAdd) && (
                <div className="grid grid-cols-2 gap-1.5 px-4 pb-3">
                  {dayHolidays.length > 0 && (
                    <div className="col-span-2 flex flex-wrap gap-1">
                      <HolidayChips holidays={dayHolidays} />
                    </div>
                  )}
                  {(showStore ? groupByStore(dayShifts) : [{ store: "", shifts: dayShifts }]).map((g) => (
                    <Fragment key={g.store || "none"}>
                      {showStore && <div className="col-span-2 pt-1 text-[11px] font-semibold text-fg-3">{g.store || "No store"}</div>}
                      {g.shifts.map((s) => (
                        <ShiftCard key={s.id} s={s} color={colorOf(s)} isManager={isManager} editable={canEdit(s)} onEdit={() => onEdit(s)} />
                      ))}
                    </Fragment>
                  ))}
                  {/* Phones: add a shift at the foot of the day */}
                  {onAdd && (
                    <button
                      type="button"
                      onClick={() => onAdd(day)}
                      aria-label={`Add a shift on ${dayName(day)}`}
                      className="col-span-2 flex h-8 items-center justify-center gap-1 rounded-lg border border-dashed border-line-strong text-[12px] font-medium text-fg-3 hover:bg-white hover:text-fg"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
