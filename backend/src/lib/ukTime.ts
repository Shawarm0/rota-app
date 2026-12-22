// The business runs on UK time. Shift dates are stored as midnight UTC of the day, with times as "HH:MM".

const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// How a stored date reads in a message: "Tue 5 Jan"
export const dayText = (date: string | Date) =>
  new Date(date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// Today in the UK: its date ("2026-12-02"), that date as stored (midnight UTC), and minutes past midnight
export function ukNow(now = new Date()) {
  const parts = fmt.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const day = `${get("year")}-${get("month")}-${get("day")}`;
  return { day, start: new Date(`${day}T00:00:00Z`), minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};

// False only for a shift today that has already ended; one past midnight ends tomorrow, so it's still on
export function notFinished(shift: { date: Date; startTime: string; endTime: string }, now = ukNow()) {
  if (shift.date.toISOString().slice(0, 10) !== now.day) return true;
  const start = toMinutes(shift.startTime);
  const end = toMinutes(shift.endTime);
  if (end <= start) return true;
  return end > now.minutes;
}
