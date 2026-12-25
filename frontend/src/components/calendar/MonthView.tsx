import clsx from "clsx";
import type { HolidayRequest, Shift } from "../../types";
import { formatDuration } from "../../lib/time";
import { isSameDay, toDateString } from "../../lib/dateUtils";
import { blockLook, groupByPerson, holidaysOn, initials, isOpen, isPending, peopleCount, personName, readableOn, shiftsOn, workedHours } from "./calendarUtils";
import { Avatar } from "../ui/Avatar";
import { DayList, HolidayStrip } from "./DayView";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface MonthViewProps {
  days: Date[];
  month: number;
  selected: Date;
  shifts: Shift[];
  holidays: HolidayRequest[];
  isManager: boolean;
  colorOf: (s: Shift) => string;
  canEdit: (s: Shift) => boolean;
  onEdit: (s: Shift) => void;
  onPick: (shifts: Shift[]) => void;
  // Desktop: open the day. Phones: select it and list it under the grid.
  onOpenDay: (day: Date) => void;
  onSelectDay: (day: Date) => void;
  showStore: boolean;
  // Staff: who they're working with on a day
  withYou?: (day: Date) => Shift[];
  today?: Date;
}

const MAX_AVATARS = 5;

function Avatars({ shifts, colorOf }: { shifts: Shift[]; colorOf: (s: Shift) => string }) {
  const people = groupByPerson(shifts.filter((s) => !isOpen(s))).map((g) => g.find(isPending) ?? g[0]);
  const shown = people.slice(0, MAX_AVATARS);
  return (
    <div className="flex items-center">
      {shown.map((s, i) => {
        const color = colorOf(s);
        const additional = s.status === "ADDITIONAL";
        return (
          <span
            key={s.id}
            className={clsx(
              "flex h-[22px] w-[22px] flex-shrink-0 items-center justify-center rounded-full text-[9.5px] font-semibold",
              i > 0 && "ml-0.5",
              isPending(s) && "border border-dashed border-warn-line bg-warn-soft text-warn-ink",
            )}
            style={
              isPending(s)
                ? undefined
                : additional
                  ? { backgroundColor: "#fff", color, boxShadow: `inset 0 0 0 1.5px ${color}` }
                  : { backgroundColor: color, color: readableOn(color) }
            }
          >
            {initials(s)}
          </span>
        );
      })}
      {people.length > MAX_AVATARS && <span className="tnum ml-1 text-[11px] font-medium text-fg-3">+{people.length - MAX_AVATARS}</span>}
    </div>
  );
}

const MAX_WITH_YOU = 4;

function WithYou({ team }: { team: Shift[] }) {
  const people = groupByPerson(team).map((g) => g[0]);
  return (
    <span className="flex items-center gap-0.5" title={`With ${people.map(personName).join(", ")}`}>
      {people.slice(0, MAX_WITH_YOU).map((s) => (
        <Avatar key={s.id} userId={s.userId} firstName={s.user?.firstName} lastName={s.user?.lastName} size="xs" />
      ))}
      {people.length > MAX_WITH_YOU && <span className="tnum ml-0.5 text-[11px] font-medium text-fg-3">+{people.length - MAX_WITH_YOU}</span>}
    </span>
  );
}

// The month as a grid of day summaries: who's on (as avatars), total hours, who's off and any open shifts.
// The full day opens on click. Phones get dots, with the selected day listed underneath.
export function MonthView(props: MonthViewProps) {
  const { days, month, selected, shifts, holidays, isManager, colorOf, withYou, onOpenDay, onSelectDay, today = new Date() } = props;
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const selectedShifts = shiftsOn(shifts, selected);
  const selectedHolidays = holidaysOn(holidays, selected);

  return (
    <>
      {/* Desktop and tablet */}
      <div className="hidden md:block">
        <div className="grid grid-cols-7 border-b border-line bg-gray-50">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-2.5 pl-3 text-xs font-medium text-fg-3">{wd}</div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={toDateString(week[0])} className="grid grid-cols-7 border-b border-line-soft last:border-b-0">
            {week.map((day) => {
              const dayShifts = shiftsOn(shifts, day);
              const dayHolidays = holidaysOn(holidays, day);
              const approved = dayHolidays.filter((h) => h.status === "APPROVED");
              const requested = dayHolidays.filter((h) => h.status !== "APPROVED");
              const open = dayShifts.filter(isOpen).length;
              const inMonth = day.getMonth() === month;
              const isToday = isSameDay(day, today);
              const team = withYou?.(day) ?? [];
              return (
                <button
                  key={toDateString(day)}
                  type="button"
                  onClick={() => onOpenDay(day)}
                  aria-label={`${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}: ${dayShifts.length} ${dayShifts.length === 1 ? "shift" : "shifts"}${team.length ? `, with ${groupByPerson(team).map((g) => personName(g[0])).join(", ")}` : ""}`}
                  className={clsx(
                    "flex min-h-[124px] min-w-0 flex-col items-stretch gap-1.5 border-l border-line-soft p-2.5 text-left transition-colors first:border-l-0 hover:bg-gray-50",
                    isToday && "bg-iris-soft/40 hover:bg-iris-soft/60",
                    !inMonth && "bg-gray-50/70",
                  )}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span
                      className={clsx(
                        "tnum flex h-6 min-w-6 items-center justify-center rounded-full text-[13px]",
                        isToday ? "bg-ink px-1 font-semibold text-white" : inMonth ? "font-medium text-fg" : "text-fg-3",
                      )}
                    >
                      {day.getDate()}
                    </span>
                    {workedHours(dayShifts) > 0 && (
                      <span className={clsx("tnum truncate text-xs", inMonth ? "text-fg-3" : "text-gray-400")}>
                        {isManager ? `${peopleCount(dayShifts)} on · ` : ""}
                        {formatDuration(workedHours(dayShifts))}
                      </span>
                    )}
                  </span>

                  <span className={clsx("flex min-w-0 flex-col gap-1.5", !inMonth && "opacity-60")}>
                    {isManager ? (
                      dayShifts.some((s) => !isOpen(s)) && <Avatars shifts={dayShifts} colorOf={colorOf} />
                    ) : (
                      dayShifts.slice(0, 2).map((s) => {
                        const look = blockLook(s, colorOf(s));
                        return (
                          <span key={s.id} className={clsx("tnum truncate rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold", look.className)} style={look.style}>
                            {s.startTime}–{s.endTime}
                          </span>
                        );
                      })
                    )}
                    {team.length > 0 && <WithYou team={team} />}
                    {(approved.length > 0 || requested.length > 0 || open > 0) && (
                      <span className="flex flex-wrap gap-1">
                        {approved.slice(0, 1).map((h) => (
                          <span key={h.id} className="max-w-full truncate rounded-md bg-bad-soft px-1.5 py-px text-[11px] font-medium text-bad">
                            {h.user?.firstName ?? "Holiday"} off
                          </span>
                        ))}
                        {approved.length > 1 && <span className="rounded-md bg-bad-soft px-1.5 py-px text-[11px] font-medium text-bad">+{approved.length - 1} off</span>}
                        {requested.length > 0 && (
                          <span className="rounded-md bg-warn-soft px-1.5 py-px text-[11px] font-medium text-warn-ink">{requested.length} requested</span>
                        )}
                        {open > 0 && (
                          <span className="hatch-open rounded-md border border-line px-1.5 text-[11px] font-medium text-fg-2">{open} open</span>
                        )}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Phones */}
      <div className="md:hidden">
        <div className="grid grid-cols-7 px-2 pt-1">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-1.5 text-center text-[11px] font-medium text-fg-3">{wd[0]}</div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={toDateString(week[0])} className="grid grid-cols-7 px-2">
            {week.map((day) => {
              const dayShifts = shiftsOn(shifts, day);
              const dayHolidays = holidaysOn(holidays, day);
              const inMonth = day.getMonth() === month;
              const isSelected = isSameDay(day, selected);
              const isToday = isSameDay(day, today);
              const dots = groupByPerson(dayShifts).slice(0, 3);
              return (
                <button
                  key={toDateString(day)}
                  type="button"
                  onClick={() => onSelectDay(day)}
                  aria-pressed={isSelected}
                  aria-label={`${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}: ${dayShifts.length} shifts`}
                  className="flex h-14 flex-col items-center gap-1 pt-1"
                >
                  <span
                    className={clsx(
                      "tnum flex h-8 w-8 items-center justify-center rounded-full text-[15px]",
                      isSelected ? "bg-ink font-semibold text-white" : isToday ? "font-semibold text-iris ring-1 ring-iris" : inMonth ? "text-fg" : "text-gray-400",
                      dayHolidays.some((h) => h.status === "APPROVED") && !isSelected && "bg-bad-soft text-bad",
                    )}
                  >
                    {day.getDate()}
                  </span>
                  <span className="flex h-1.5 items-center gap-[3px]">
                    {dots.map((g) => (
                      <span
                        key={g[0].id}
                        className={clsx("h-1.5 w-1.5 rounded-full", isOpen(g[0]) && "bg-line-strong")}
                        style={isOpen(g[0]) ? undefined : { backgroundColor: colorOf(g[0]) }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        ))}

        <div className="mt-2 border-t border-line">
          <div className="flex items-baseline justify-between px-4 pb-1 pt-3">
            <h3 className="text-[15px] font-semibold">{selected.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</h3>
            <button type="button" onClick={() => onOpenDay(selected)} className="text-[13px] font-medium text-iris">
              Day view
            </button>
          </div>
          {selectedHolidays.length > 0 && <div className="px-4 pb-2"><HolidayStrip holidays={selectedHolidays} /></div>}
          {selectedShifts.length === 0 ? (
            <p className="px-4 pb-4 text-[13px] text-fg-3">No shifts this day.</p>
          ) : (
            <DayList shifts={selectedShifts} colorOf={colorOf} canEdit={props.canEdit} onEdit={props.onEdit} onPick={props.onPick} showStore={props.showStore} />
          )}
        </div>
      </div>
    </>
  );
}
