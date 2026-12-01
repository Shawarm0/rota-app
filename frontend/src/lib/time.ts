// "07:30" → 7.5
export function toHours(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) + (m || 0) / 60;
}

// Length of a shift in hours; an end before the start runs past midnight
export function shiftHours(startTime: string, endTime: string): number {
  const start = toHours(startTime);
  let end = toHours(endTime);
  if (end <= start) end += 24;
  return end - start;
}

// Up to 2 decimal places, matching Reports (7h15m shows as 7.25h)
export function formatHours(hours: number) {
  return `${Math.round(hours * 100) / 100}h`;
}

// Hours and minutes for odd lengths: 3.1667 → "3h 10m", 8 → "8h"
export function formatDuration(hours: number) {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!m) return `${h}h`;
  return h ? `${h}h ${m}m` : `${m}m`;
}

// "07:00 – 15:00"
export function timeRange(startTime: string, endTime: string) {
  return `${startTime} – ${endTime}`;
}

// Morning, afternoon or evening, from when a shift starts
export function partOfDay(startTime: string): "Morning" | "Afternoon" | "Evening" {
  const h = toHours(startTime);
  if (h < 12) return "Morning";
  if (h < 17) return "Afternoon";
  return "Evening";
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

// Reads what people type: "9" → 09:00, "930" → 09:30, "17.15" → 17:15, "5pm" → 17:00, "12am" → 00:00
export function parseTime(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  const m = s.match(/^(\d{1,2})(?:[:.h]?(\d{2}))?(am|pm|a|p)?$/) || s.match(/^(\d)(\d{2})(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const mer = m[3];
  if (mer) {
    if (h < 1 || h > 12) return null;
    if (mer.startsWith("p") && h !== 12) h += 12;
    if (mer.startsWith("a") && h === 12) h = 0;
  }
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
