export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatShortDate(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

export function formatDay(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-GB", { weekday: "short" });
}

export function getDaysInMonth(year: number, month: number): Date[] {
  const days: Date[] = [];
  const date = new Date(year, month, 1);
  while (date.getMonth() === month) {
    days.push(new Date(date));
    date.setDate(date.getDate() + 1);
  }
  return days;
}

export function isSameDay(a: Date | string, b: Date | string): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

// Uses the local calendar date. toISOString() would convert to UTC first, which gives the
// previous day for local midnight during British Summer Time.
export function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

// "14–27 Dec", or "28 Dec – 10 Jan" across months
export function formatRange(start: string | Date, end: string | Date): string {
  const a = new Date(start);
  const b = new Date(end);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()}–${formatShortDate(b)}`;
  return `${formatShortDate(a)} – ${formatShortDate(b)}`;
}

// "2026-12-01" as a local date (new Date("2026-12-01") would be UTC midnight)
export function fromDateString(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

// "Tue 1 Dec 2026"
export function formatFieldDate(date: string | Date): string {
  const d = typeof date === "string" ? fromDateString(date) : date;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

// Whole days from a to b, counting both ends: Mon–Wed is 3
export function daysInclusive(a: Date | string, b: Date | string): number {
  const da = typeof a === "string" ? fromDateString(a) : a;
  const db = typeof b === "string" ? fromDateString(b) : b;
  const ms = new Date(db.getFullYear(), db.getMonth(), db.getDate()).getTime() - new Date(da.getFullYear(), da.getMonth(), da.getDate()).getTime();
  return Math.round(ms / 86400000) + 1;
}

// "Mon 21 – Wed 23 Dec", "Mon 28 Dec – Fri 1 Jan", or one day "Mon 21 Dec"
export function formatDayRange(start: string | Date, end: string | Date): string {
  const a = typeof start === "string" ? fromDateString(start) : start;
  const b = typeof end === "string" ? fromDateString(end) : end;
  const day = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
  const full = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  if (isSameDay(a, b)) return full(a);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${day(a)} – ${full(b)}`;
  return `${full(a)} – ${full(b)}`;
}

// A moment in words: "18:30" today, otherwise "Sat 26 Dec, 18:30"
export function momentText(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return isSameDay(d, new Date()) ? time : `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}
