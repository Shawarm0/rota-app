import clsx from "clsx";
import { PersonLink } from "../people/PersonLink";
import { CalendarClock, ChevronRight } from "lucide-react";
import type { HolidayRequest, Shift } from "../../types";
import { formatDuration, shiftHours, toHours } from "../../lib/time";
import { isSameDay } from "../../lib/dateUtils";
import { EmptyState } from "../ui/EmptyState";
import { ShiftTimeline } from "../timeline/ShiftTimeline";
import { fitHours } from "../timeline/fitHours";
import {
  blockLook,
  groupByPerson,
  groupByStore,
  initials,
  isOpen,
  peopleCount,
  personName,
  readableOn,
  statusNote,
  workedHours,
} from "./calendarUtils";
import { term } from "../../lib/terms";

export interface DayViewProps {
  day: Date;
  shifts: Shift[];
  holidays: HolidayRequest[];
  colorOf: (s: Shift) => string;
  canEdit: (s: Shift) => boolean;
  onEdit: (s: Shift) => void;
  // A person's split day on phones: let them pick which shift to edit
  onPick: (shifts: Shift[]) => void;
  showStore: boolean;
  now?: Date;
}

function PersonDot({ group, color }: { group: Shift[]; color: string }) {
  const s = group[0];
  if (isOpen(s)) {
    return <span className="hatch-open flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-line text-[11px] font-semibold text-fg-2">?</span>;
  }
  return (
    <span
      className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
      style={{ backgroundColor: color, color: readableOn(color) }}
      aria-hidden="true"
    >
      {initials(s)}
    </span>
  );
}

export function HolidayStrip({ holidays }: { holidays: HolidayRequest[] }) {
  if (!holidays.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
      <span className="text-fg-3">Off:</span>
      {holidays.map((h) => (
        <span
          key={h.id}
          title={h.reason ?? undefined}
          className={clsx("rounded-md px-1.5 py-0.5", h.status === "APPROVED" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn-ink")}
        >
          {h.user ? `${h.user.firstName} ${h.user.lastName}` : "Holiday"}
          {h.status !== "APPROVED" && " · requested"}
        </span>
      ))}
    </div>
  );
}

// One day as a timeline: a row per person (split days keep both shifts on the row), grouped by store.
// Phones get a list with small bars instead.
export function DayView({ day, shifts, holidays, colorOf, canEdit, onEdit, onPick, showStore, now = new Date() }: DayViewProps) {
  if (!shifts.length) {
    return (
      <div className="px-4 py-2 sm:px-5">
        {holidays.length > 0 && <div className="pt-3"><HolidayStrip holidays={holidays} /></div>}
        <EmptyState icon={CalendarClock} title="No shifts this day" description="Shifts show here once a rota is published." />
      </div>
    );
  }

  const isToday = isSameDay(day, now);
  const nowH = isToday ? now.getHours() + now.getMinutes() / 60 : null;
  const stores = groupByStore(shifts);
  const multiStore = stores.length > 1 || showStore;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3.5 sm:px-5">
        <p className="tnum text-[13px] text-fg-2">
          <span className="font-semibold text-fg">{shifts.length} {shifts.length === 1 ? "shift" : "shifts"}</span> ·{" "}
          {peopleCount(shifts)} {peopleCount(shifts) === 1 ? "person" : "people"} · {formatDuration(workedHours(shifts))}
        </p>
        <HolidayStrip holidays={holidays} />
      </div>

      {/* Desktop and tablet: timeline fitted to the day's shifts */}
      <div className="hidden px-5 pb-5 pt-1 sm:block">
        <ShiftTimeline
          now={nowH}
          sections={stores.map(({ store, shifts: storeShifts }) => ({
            id: store || "none",
            header: multiStore ? (
              <div className="flex items-baseline gap-2">
                <h3 className="text-[13px] font-semibold text-fg">{store || `No ${term.store}`}</h3>
                <span className="tnum text-xs text-fg-3">
                  {storeShifts.length} {storeShifts.length === 1 ? "shift" : "shifts"} · {formatDuration(workedHours(storeShifts))}
                </span>
              </div>
            ) : undefined,
            rows: groupByPerson(storeShifts).map((group) => {
              const color = colorOf(group[0]);
              const hours = group.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
              return {
                id: group[0].id,
                label: (
                  <>
                    <PersonDot group={group} color={color} />
                    <div className="min-w-0">
                      <PersonLink userId={group[0].userId} className="block truncate text-[13px] font-medium text-fg">
                        {personName(group[0])}
                      </PersonLink>
                      <p className="tnum truncate text-xs text-fg-3">
                        {formatDuration(hours)}
                        {group.length > 1 && ` · ${group.length} shifts`}
                      </p>
                    </div>
                  </>
                ),
                bars: group.map((s) => {
                  const start = toHours(s.startTime);
                  const look = blockLook(s, color);
                  const note = statusNote(s);
                  return {
                    id: s.id,
                    start,
                    end: start + shiftHours(s.startTime, s.endTime),
                    startTime: s.startTime,
                    endTime: s.endTime,
                    className: look.className,
                    style: look.style,
                    prefix: s.status === "ADDITIONAL" && !isOpen(s) ? <span style={{ color }} aria-hidden="true">+</span> : undefined,
                    suffix: note && note !== "Additional" ? note : undefined,
                    title: `${personName(s)}, ${s.startTime} to ${s.endTime}${note ? `, ${note.toLowerCase()}` : ""}${s.notes ? `. ${s.notes}` : ""}`,
                    onClick: canEdit(s) ? () => onEdit(s) : undefined,
                  };
                }),
              };
            }),
          }))}
        />
      </div>

      {/* Phones: list */}
      <div className="pb-2 pt-1 sm:hidden">
        <DayList shifts={shifts} colorOf={colorOf} canEdit={canEdit} onEdit={onEdit} onPick={onPick} showStore={multiStore} />
      </div>
    </div>
  );
}

interface DayListProps {
  shifts: Shift[];
  colorOf: (s: Shift) => string;
  canEdit: (s: Shift) => boolean;
  onEdit: (s: Shift) => void;
  onPick: (shifts: Shift[]) => void;
  showStore: boolean;
}

// A day as a list: one row per person with their times and where the shifts fall in the day
export function DayList({ shifts, colorOf, canEdit, onEdit, onPick, showStore }: DayListProps) {
  const { lo, hi } = fitHours(shifts.map((s) => ({ start: toHours(s.startTime), end: toHours(s.startTime) + shiftHours(s.startTime, s.endTime) })));
  const pos = (h: number) => ((Math.min(Math.max(h, lo), hi) - lo) / (hi - lo)) * 100;
  return (
    <>
      {groupByStore(shifts).map(({ store, shifts: storeShifts }) => (
        <section key={store || "none"}>
          {showStore && (
            <div className="flex items-baseline gap-2 bg-gray-50 px-4 py-2 text-xs">
              <h3 className="font-semibold text-fg-2">{store || `No ${term.store}`}</h3>
              <span className="tnum text-fg-3">{storeShifts.length} {storeShifts.length === 1 ? "shift" : "shifts"}</span>
            </div>
          )}
          <ul>
            {groupByPerson(storeShifts).map((group) => {
              const color = colorOf(group[0]);
              const editable = group.some(canEdit);
              const notes = group.map(statusNote).filter(Boolean);
              return (
                <li key={group[0].id} className="border-t border-line-soft first:border-t-0">
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => (group.length === 1 ? onEdit(group[0]) : onPick(group))}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left disabled:cursor-default"
                  >
                    <PersonDot group={group} color={color} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-fg">{personName(group[0])}</span>
                      <span className="tnum block text-[13px] text-fg-3">
                        {group.map((s) => `${s.startTime}–${s.endTime}`).join(", ")}
                        {notes.length > 0 && ` · ${[...new Set(notes)].join(", ")}`}
                      </span>
                      {group.some((s) => s.notes) && (
                        <span className="block truncate text-xs text-fg-2">{group.map((s) => s.notes).filter(Boolean).join(" · ")}</span>
                      )}
                    </span>
                    <span className="relative h-2 w-20 flex-shrink-0 rounded-full bg-line-soft" aria-hidden="true">
                      {group.map((s) => {
                        const start = toHours(s.startTime);
                        const end = start + shiftHours(s.startTime, s.endTime);
                        return (
                          <span
                            key={s.id}
                            className={clsx("absolute inset-y-0 rounded-full", isOpen(s) && "bg-line-strong")}
                            style={isOpen(s) ? { left: `${pos(start)}%`, width: `${pos(end) - pos(start)}%` } : { left: `${pos(start)}%`, width: `${pos(end) - pos(start)}%`, backgroundColor: color, opacity: s.status === "ADDITIONAL" ? 0.55 : 1 }}
                          />
                        );
                      })}
                    </span>
                    {editable && <ChevronRight className="h-4 w-4 flex-shrink-0 text-fg-3" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
