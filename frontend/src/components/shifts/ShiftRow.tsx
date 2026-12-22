import { AlertTriangle, MapPin } from "lucide-react";
import clsx from "clsx";
import type { Shift } from "../../types";
import { ShiftBadge } from "../ui/Badge";
import { formatHours, shiftHours } from "../../lib/time";
import { isSameDay } from "../../lib/dateUtils";

// One shift in a list: a date block, the times and where, and its status
export function ShiftRow({ shift, action, className, warning, hideStatus }: { shift: Shift; action?: React.ReactNode; className?: string; warning?: string | null; hideStatus?: boolean }) {
  const date = new Date(shift.date);
  const today = isSameDay(date, new Date());
  const store = shift.location ?? shift.rota?.location?.name ?? null;
  return (
    <div className={clsx("flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5", className)}>
      <div
        className={clsx(
          "tnum flex w-11 flex-shrink-0 flex-col items-center rounded-[10px] py-1",
          today ? "bg-iris text-white" : "bg-canvas text-fg",
        )}
      >
        <span className={clsx("text-[11px] font-semibold uppercase tracking-[0.04em]", today ? "text-white/80" : "text-fg-3")}>
          {date.toLocaleDateString("en-GB", { weekday: "short" })}
        </span>
        <span className="text-[17px] font-semibold leading-5">{date.getDate()}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="tnum text-[15px] font-semibold">
          {shift.startTime} – {shift.endTime}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-fg-3">
          {today && <span className="font-semibold text-iris">Today</span>}
          <span className="tnum">{formatHours(shiftHours(shift.startTime, shift.endTime))}</span>
          {store && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              {store}
            </span>
          )}
        </div>
        {shift.notes && <p className="mt-1 text-[13px] text-fg-2">{shift.notes}</p>}
        {warning && (
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-bad-soft px-2 py-0.5 text-[12.5px] font-medium text-bad">
            <AlertTriangle className="h-3.5 w-3.5" /> {warning}
          </p>
        )}
      </div>
      <div className="flex flex-shrink-0 flex-col items-end gap-2">
        {!hideStatus && <ShiftBadge status={shift.status} />}
        {action}
      </div>
    </div>
  );
}
