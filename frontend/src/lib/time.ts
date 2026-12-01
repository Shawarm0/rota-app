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
