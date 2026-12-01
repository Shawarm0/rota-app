import clsx from "clsx";
import { CalendarClock, ChevronRight } from "lucide-react";
import type { HolidayRequest, Shift } from "../../types";
import { formatDuration, shiftHours, toHours } from "../../lib/time";
import { isSameDay } from "../../lib/dateUtils";
import { EmptyState } from "../ui/EmptyState";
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

const LABEL_W = 200;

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

  const starts = shifts.map((s) => toHours(s.startTime));
  const ends = shifts.map((s) => toHours(s.startTime) + shiftHours(s.startTime, s.endTime));
  const axisStart = Math.min(6, Math.floor(Math.min(...starts) / 2) * 2);
  const axisEnd = Math.max(22, Math.ceil(Math.max(...ends) / 2) * 2);
  const span = axisEnd - axisStart;
  const pos = (h: number) => ((Math.min(Math.max(h, axisStart), axisEnd) - axisStart) / span) * 100;
  const isToday = isSameDay(day, now);
  const nowH = now.getHours() + now.getMinutes() / 60;
  const showNow = isToday && nowH >= axisStart && nowH <= axisEnd;
  const ticks: number[] = [];
  for (let h = axisStart; h <= axisEnd; h += 2) if (!showNow || Math.abs(h - nowH) > 0.9) ticks.push(h);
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

      {/* Desktop and tablet: timeline */}
      <div className="hidden overflow-x-auto px-5 pb-5 pt-2 sm:block">
        <div className="min-w-[640px]">
          <div className="relative h-7" style={{ marginLeft: LABEL_W }}>
            {ticks.map((h) => (
              <span key={h} className="tnum absolute bottom-1.5 -translate-x-1/2 text-[11.5px] text-fg-3" style={{ left: `${pos(h)}%` }}>
                {String(h % 24).padStart(2, "0")}:00
              </span>
            ))}
            {showNow && (
              <span
                className="tnum absolute bottom-1 -translate-x-1/2 rounded-md bg-[#f04438] px-1.5 text-[11px] font-semibold leading-[18px] text-white"
                style={{ left: `${pos(nowH)}%` }}
              >
                {now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </div>

          <div className="relative">
            <div
              className="pointer-events-none absolute inset-y-0 right-0"
              style={{
                left: LABEL_W,
                backgroundImage: "linear-gradient(to right, var(--color-line-soft) 1px, transparent 1px)",
                backgroundSize: `${(2 / span) * 100}% 100%`,
              }}
            />
            {showNow && (
              <div
                className="pointer-events-none absolute inset-y-0 z-0 w-0.5 bg-[#f04438]/80"
                style={{ left: `calc(${LABEL_W}px + (100% - ${LABEL_W}px) * ${pos(nowH) / 100})` }}
              />
            )}

            {stores.map(({ store, shifts: storeShifts }) => (
              <section key={store || "none"} aria-label={store || "No store"}>
                {multiStore && (
                  <div className="relative z-[1] flex items-baseline gap-2 bg-white pb-1.5 pt-3 first:pt-1">
                    <h3 className="text-[13px] font-semibold text-fg">{store || "No store"}</h3>
                    <span className="tnum text-xs text-fg-3">
                      {storeShifts.length} {storeShifts.length === 1 ? "shift" : "shifts"} · {formatDuration(workedHours(storeShifts))}
                    </span>
                  </div>
                )}
                {groupByPerson(storeShifts).map((group) => {
                  const color = colorOf(group[0]);
                  const hours = group.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
                  return (
                    <div key={group[0].id} className="relative flex h-11 items-center border-t border-line-soft first:border-t-0">
                      <div className="flex flex-shrink-0 items-center gap-2.5 pr-3" style={{ width: LABEL_W }}>
                        <PersonDot group={group} color={color} />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-fg">{personName(group[0])}</p>
                          <p className="tnum text-xs text-fg-3">
                            {formatDuration(hours)}
                            {group.length > 1 && ` · ${group.length} shifts`}
                          </p>
                        </div>
                      </div>
                      <div className="relative h-8 flex-1">
                        {group.map((s) => {
                          const start = toHours(s.startTime);
                          const end = start + shiftHours(s.startTime, s.endTime);
                          const look = blockLook(s, color);
                          const editable = canEdit(s);
                          const note = statusNote(s);
                          const label = `${personName(s)}, ${s.startTime} to ${s.endTime}${note ? `, ${note.toLowerCase()}` : ""}${s.notes ? `. ${s.notes}` : ""}`;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              disabled={!editable}
                              onClick={() => onEdit(s)}
                              title={label}
                              aria-label={editable ? `${label}. Edit shift` : label}
                              className={clsx(
                                "tnum absolute inset-y-0 z-[1] flex items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-lg px-2.5 text-left text-xs font-semibold transition-[filter,box-shadow]",
                                look.className,
                                editable ? "cursor-pointer hover:brightness-[0.96] hover:shadow-card" : "cursor-default",
                              )}
                              style={{ ...look.style, left: `${pos(start)}%`, width: `calc(${pos(end) - pos(start)}% - 2px)` }}
                            >
                              {s.status === "ADDITIONAL" && !isOpen(s) && <span style={{ color }} aria-hidden="true">+</span>}
                              {s.startTime} – {s.endTime}
                              {note && note !== "Additional" && <span className="font-medium opacity-80">· {note}</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </div>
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
  const pos = (h: number) => (Math.min(Math.max(h - 6, 0), 17) / 17) * 100;
  return (
    <>
      {groupByStore(shifts).map(({ store, shifts: storeShifts }) => (
        <section key={store || "none"}>
          {showStore && (
            <div className="flex items-baseline gap-2 bg-gray-50 px-4 py-2 text-xs">
              <h3 className="font-semibold text-fg-2">{store || "No store"}</h3>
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
