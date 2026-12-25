import { Fragment } from "react";
import clsx from "clsx";
import type { HolidayRequest, Shift } from "../../types";
import { formatDuration } from "../../lib/time";
import { isSameDay, toDateString } from "../../lib/dateUtils";
import { blockLook, groupByPerson, groupByStore, holidaysOn, isOpen, peopleCount, personName, shiftStore, shiftsOn, statusNote, workedHours } from "./calendarUtils";
import { Avatar } from "../ui/Avatar";
import { term } from "../../lib/terms";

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
  // Staff: who they're working with on a day
  withYou?: (day: Date) => Shift[];
  today?: Date;
}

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

const WITH_YOU_MAX = 6;

// Under your own shift: who else is on, with their times. Opens the day.
function WithYou({ team, day, onOpenDay }: { team: Shift[]; day: Date; onOpenDay: (day: Date) => void }) {
  if (!team.length) return null;
  const people = groupByPerson(team);
  const more = people.length - WITH_YOU_MAX;
  return (
    <button
      type="button"
      onClick={() => onOpenDay(day)}
      aria-label={`Working with you: ${people.map((g) => `${personName(g[0])}, ${g.map((s) => `${s.startTime} to ${s.endTime}`).join(" and ")}`).join("; ")}. Open the day`}
      className="flex w-full flex-col gap-2 rounded-lg px-1.5 py-2 text-left transition-colors hover:bg-line-soft/70"
    >
      <span className="text-[11px] font-semibold text-fg-3">With you</span>
      {people.slice(0, WITH_YOU_MAX).map((g) => (
        <span key={g[0].id} className="flex w-full min-w-0 items-center gap-2">
          <Avatar userId={g[0].userId} firstName={g[0].user?.firstName} lastName={g[0].user?.lastName} size="xs" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium leading-4 text-fg">{personName(g[0])}</span>
            {g.map((s) => (
              <span key={s.id} className="tnum block text-[11px] leading-[14px] text-fg-3">
                {s.startTime} – {s.endTime}
              </span>
            ))}
          </span>
        </span>
      ))}
      {more > 0 && <span className="text-[11px] font-medium text-iris">+{more} more</span>}
    </button>
  );
}

// A week: a column per day on larger screens, a day-by-day list on phones
export function WeekView({ days, shifts, holidays, isManager, colorOf, canEdit, onEdit, onOpenDay, showStore, withYou, today = new Date() }: WeekViewProps) {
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
              <div key={toDateString(day)} className={clsx("flex min-w-0 flex-col", isToday ? "bg-iris-soft/30" : weekend && "bg-gray-50/70")}>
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
                      {showStore && <div className="truncate px-1 pt-1 text-[11px] font-semibold text-fg-3">{g.store || `No ${term.store}`}</div>}
                      {g.shifts.map((s) => (
                        <ShiftCard key={s.id} s={s} color={colorOf(s)} isManager={isManager} editable={canEdit(s)} onEdit={() => onEdit(s)} />
                      ))}
                    </Fragment>
                  ))}
                  {withYou && <WithYou team={withYou(day)} day={day} onOpenDay={onOpenDay} />}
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
              {(dayHolidays.length > 0 || dayShifts.length > 0) && (
                <div className="grid grid-cols-2 gap-1.5 px-4 pb-3">
                  {dayHolidays.length > 0 && (
                    <div className="col-span-2 flex flex-wrap gap-1">
                      <HolidayChips holidays={dayHolidays} />
                    </div>
                  )}
                  {(showStore ? groupByStore(dayShifts) : [{ store: "", shifts: dayShifts }]).map((g) => (
                    <Fragment key={g.store || "none"}>
                      {showStore && <div className="col-span-2 pt-1 text-[11px] font-semibold text-fg-3">{g.store || `No ${term.store}`}</div>}
                      {g.shifts.map((s) => (
                        <ShiftCard key={s.id} s={s} color={colorOf(s)} isManager={isManager} editable={canEdit(s)} onEdit={() => onEdit(s)} />
                      ))}
                    </Fragment>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
