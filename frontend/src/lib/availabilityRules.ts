import type { AvailabilityRule } from "../api/time.api";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Monday = 0, for a "YYYY-MM-DD" date
export const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// Minutes from midnight; an end at or before the start runs past midnight
function span(t: { startTime: string; endTime: string }): [number, number] {
  const a = toMin(t.startTime);
  let b = toMin(t.endTime);
  if (b <= a) b += 1440;
  return [a, b];
}
function overlaps(a: { startTime: string; endTime: string }, b: { startTime: string; endTime: string }) {
  const [a1, a2] = span(a);
  const [b1, b2] = span(b);
  return a1 < b2 && b1 < a2;
}

// Whether someone's availability rules out a shift (or the day, when no times are given).
// Returns a short reason, or null when they can work it.
export function availabilityClash(rules: AvailabilityRule[] | undefined, userId: string, date: string, times?: { startTime?: string; endTime?: string }) {
  if (!rules?.length) return null;
  const valid = times?.startTime && times?.endTime ? (times as { startTime: string; endTime: string }) : null;
  const note = (r: AvailabilityRule) => (r.note ? ` (${r.note})` : "");
  for (const r of rules) {
    if (r.userId !== userId || r.date?.slice(0, 10) !== date) continue;
    if (!r.startTime || !r.endTime) return `Can't work this day${note(r)}`;
    if (!valid || overlaps(valid, { startTime: r.startTime, endTime: r.endTime })) return `Can't work ${r.startTime}–${r.endTime}${note(r)}`;
  }
  const day = weekdayOf(date);
  const weekly = rules.find((r) => r.userId === userId && r.dayOfWeek === day);
  if (!weekly) return null;
  if (weekly.kind === "UNAVAILABLE") return `Not available on ${WEEKDAYS[day]}s`;
  if (weekly.startTime && weekly.endTime && valid) {
    const [s, e] = span(valid);
    const [ws, we] = span({ startTime: weekly.startTime, endTime: weekly.endTime });
    if (s < ws || e > we) return `Only available ${weekly.startTime}–${weekly.endTime} on ${WEEKDAYS[day]}s`;
  }
  return null;
}
