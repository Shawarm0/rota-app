// Rota's times are UK local ("09:00" on a date). Helpers to line instants up with them.

const LONDON = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// The London date ("2026-12-20") and minutes after midnight of an instant
export function londonParts(at: Date) {
  const p = Object.fromEntries(LONDON.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

// Length of a shift in minutes; one that ends at or before it starts runs past midnight
export function shiftMinutes(startTime: string, endTime: string) {
  const d = toMinutes(endTime) - toMinutes(startTime);
  return d > 0 ? d : d + 1440;
}

// Minutes actually worked: clocked time less breaks (never below zero)
export function workedMinutes(entry: { clockIn: Date; clockOut: Date | null; breakMinutes: number }, now = new Date()) {
  const end = entry.clockOut ?? now;
  return Math.max(0, Math.round((end.getTime() - entry.clockIn.getTime()) / 60_000) - entry.breakMinutes);
}

// How long after clocking out someone can undo it themselves
export const UNDO_CLOCK_OUT_MINUTES = 30;

export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
