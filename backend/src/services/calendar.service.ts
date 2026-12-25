import prisma from "../lib/db.js";
import { CLOSED, closedBecause } from "../lib/billing.js";

const TZ = "Europe/London";

// Text values can't contain raw commas, semicolons or newlines
function esc(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

// Lines longer than 75 bytes continue on the next line after a space
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest, "utf8") > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut), "utf8") > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  out.push(rest);
  return out.join("\r\n");
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

// "20261201", "09:30" → "20261201T093000"
const local = (day: string, time: string) => `${day}T${time.replace(":", "")}00`;

// Their published shifts (and approved holidays) from two months back to six months ahead, as an iCalendar feed
export async function buildFeed(token: string): Promise<string | null> {
  if (!token || token.length < 20) return null;
  const user = await prisma.user.findUnique({
    where: { calendarToken: token },
    select: { id: true, active: true, business: { select: { name: true, ...CLOSED } } },
  });
  if (!user || !user.active || closedBecause(user.business)) return null;

  const now = new Date();
  const from = addDays(now, -60);
  const to = addDays(now, 180);
  const [shifts, holidays] = await Promise.all([
    prisma.shift.findMany({
      where: {
        userId: user.id,
        crossStoreStatus: { not: "PENDING" },
        rota: { status: "PUBLISHED" },
        date: { gte: from, lte: to },
      },
      include: { rota: { select: { location: { select: { name: true } } } } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    }),
    prisma.holidayRequest.findMany({
      where: { userId: user.id, status: "APPROVED", date: { gte: from, lte: to } },
      orderBy: { date: "asc" },
    }),
  ]);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Rota//Shifts//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(user.business ? `Shifts · ${user.business.name}` : "Shifts")}`,
    `X-WR-TIMEZONE:${TZ}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    "BEGIN:VTIMEZONE",
    `TZID:${TZ}`,
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0000",
    "TZOFFSETTO:+0100",
    "TZNAME:BST",
    "DTSTART:19700329T010000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0000",
    "TZNAME:GMT",
    "DTSTART:19701025T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  for (const s of shifts) {
    const day = ymd(s.date);
    // An end at or before the start runs past midnight
    const endDay = s.endTime <= s.startTime ? ymd(addDays(s.date, 1)) : day;
    const store = s.location ?? s.rota.location?.name ?? null;
    const extra = s.status === "ADDITIONAL" ? " (additional)" : "";
    lines.push(
      "BEGIN:VEVENT",
      `UID:shift-${s.id}@rota`,
      `DTSTAMP:${stamp(s.updatedAt)}`,
      `LAST-MODIFIED:${stamp(s.updatedAt)}`,
      `DTSTART;TZID=${TZ}:${local(day, s.startTime)}`,
      `DTEND;TZID=${TZ}:${local(endDay, s.endTime)}`,
      `SUMMARY:${esc(`${store ? `Work · ${store}` : "Work"}${extra}`)}`,
      ...(store ? [`LOCATION:${esc(store)}`] : []),
      ...(s.notes ? [`DESCRIPTION:${esc(s.notes)}`] : []),
      "TRANSP:OPAQUE",
      "END:VEVENT",
    );
  }

  for (const h of holidays) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:holiday-${h.id}@rota`,
      `DTSTAMP:${stamp(h.updatedAt)}`,
      `DTSTART;VALUE=DATE:${ymd(h.date)}`,
      `DTEND;VALUE=DATE:${ymd(addDays(h.date, 1))}`,
      "SUMMARY:Holiday",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
