import { ukNow } from "./ukTime.js";


function toMinutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

// Length of a shift in minutes. An end time at or before the start time means the shift runs past midnight.
export function shiftMinutes(startTime: string, endTime: string) {
  const minutes = toMinutes(endTime) - toMinutes(startTime);
  return minutes > 0 ? minutes : minutes + 24 * 60;
}

// Whether two shifts on the same day overlap, including ones that run past midnight
export function shiftsOverlap(a: { startTime: string; endTime: string }, b: { startTime: string; endTime: string }) {
  const [aStart, bStart] = [toMinutes(a.startTime), toMinutes(b.startTime)];
  return aStart < bStart + shiftMinutes(b.startTime, b.endTime) && bStart < aStart + shiftMinutes(a.startTime, a.endTime);
}

// Whether two shifts overlap whatever days they're on, so an overnight shift counts against the next morning
export function shiftsClash(
  a: { date: string | Date; startTime: string; endTime: string },
  b: { date: string | Date; startTime: string; endTime: string },
) {
  const span = (s: typeof a) => {
    const start = new Date(s.date).getTime() / 60_000 + toMinutes(s.startTime);
    return [start, start + shiftMinutes(s.startTime, s.endTime)];
  };
  const [a1, a2] = span(a);
  const [b1, b2] = span(b);
  return a1 < b2 && b1 < a2;
}

// The day before to the day after: where a shift that clashes with one on this day can start
export function daysAround(date: string | Date) {
  const day = new Date(date).getTime();
  return { gte: new Date(day - 86_400_000), lte: new Date(day + 86_400_000) };
}

// Whether a shift on any day is over
export function shiftHasEnded(shift: { date: Date; startTime: string; endTime: string }, now = ukNow()) {
  const end = shift.date.getTime() + (toMinutes(shift.startTime) + shiftMinutes(shift.startTime, shift.endTime)) * 60_000;
  return end <= now.start.getTime() + now.minutes * 60_000;
}

// Rounded for display only; always add up minutes first so rounding doesn't accumulate
export function minutesToHours(minutes: number) {
  return Math.round((minutes / 60) * 100) / 100;
}

// Monday (UTC midnight) of the week containing the given YYYY-MM-DD date, matching how shift dates are stored
export function weekBounds(date: string) {
  const start = new Date(`${date}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start, end };
}

// Totals for a set of worked shifts. Rota shifts are ASSIGNED; extra shifts are ADDITIONAL (claimed from the
// shift pot, covers and additional shifts). Open (AVAILABLE) shifts aren't worked, so they're ignored.
export function summariseShifts(shifts: { status: string; startTime: string; endTime: string }[]) {
  let rotaMinutes = 0;
  let extraMinutes = 0;
  let rotaShifts = 0;
  let extraShifts = 0;
  for (const shift of shifts) {
    const minutes = shiftMinutes(shift.startTime, shift.endTime);
    if (shift.status === "ASSIGNED") {
      rotaShifts++;
      rotaMinutes += minutes;
    } else if (shift.status === "ADDITIONAL") {
      extraShifts++;
      extraMinutes += minutes;
    }
  }
  return { rotaShifts, extraShifts, rotaMinutes, extraMinutes, totalMinutes: rotaMinutes + extraMinutes };
}
