import type { HolidayRequest, HolidayStatus, User } from "../types";
import { addDays, fromDateString, toDateString } from "./dateUtils";

// A request for several days is stored as one row per day; people think of it as one booking
export interface HolidayBooking {
  key: string;
  ids: string[];
  requests: HolidayRequest[];
  userId: string;
  user?: User;
  start: string;
  end: string;
  days: number;
  status: HolidayStatus;
  reason: string | null;
  canDecide?: boolean;
}

const day = (r: HolidayRequest) => r.date.slice(0, 10);

// Same person, status and reason, on back-to-back days, asked for within a minute of each other
export function groupHolidays(requests: HolidayRequest[]): HolidayBooking[] {
  const sorted = [...requests].sort((a, b) => a.userId.localeCompare(b.userId) || day(a).localeCompare(day(b)));
  const out: HolidayBooking[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const prev = last?.requests[last.requests.length - 1];
    const joins =
      last &&
      prev &&
      last.userId === r.userId &&
      last.status === r.status &&
      (last.reason ?? "") === (r.reason ?? "") &&
      toDateString(addDays(fromDateString(day(prev)), 1)) === day(r) &&
      Math.abs(new Date(prev.createdAt).getTime() - new Date(r.createdAt).getTime()) < 60_000;
    if (joins) {
      last.requests.push(r);
      last.ids.push(r.id);
      last.end = day(r);
      last.days += 1;
      last.canDecide = last.canDecide && r.canDecide;
    } else {
      out.push({
        key: r.id,
        ids: [r.id],
        requests: [r],
        userId: r.userId,
        user: r.user,
        start: day(r),
        end: day(r),
        days: 1,
        status: r.status,
        reason: r.reason,
        canDecide: r.canDecide,
      });
    }
  }
  return out;
}

// Every day a booking covers, as "2026-12-21"
export function bookingDates(b: { start: string; end: string }) {
  const out: string[] = [];
  for (let d = fromDateString(b.start); toDateString(d) <= b.end; d = addDays(d, 1)) out.push(toDateString(d));
  return out;
}
