import { Prisma } from "@prisma/client";
import prisma from "../lib/db.js";
import { FEATURES } from "../lib/features.js";

// The system admin's statistics: week by week, business by business, and who needs a hand

const DAY = 86_400_000;

function today() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function monday() {
  const d = today();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

// Notes that someone used Rota today. Never holds up, or breaks, what they were doing.
export function noteUse(user: { id: string; role: string }) {
  if (user.role === "SYSTEM_ADMIN") return;
  void prisma.dailyUse.createMany({ data: [{ userId: user.id, date: today() }], skipDuplicates: true }).catch(() => {});
}

// A shift's length in hours; an end at or before the start runs past midnight (as lib/time.ts in the app)
const HOURS = Prisma.sql`(EXTRACT(EPOCH FROM (s."endTime"::time - s."startTime"::time)) / 3600 + CASE WHEN s."endTime" <= s."startTime" THEN 24 ELSE 0 END)`;

// ---------- Week by week

const METRICS = ["people", "newPeople", "shifts", "hours", "unfilled", "published", "holidays", "clockIns"] as const;
type Metric = (typeof METRICS)[number];
export type Week = { start: string } & Record<Metric, number>;

export async function weekly(weeks: number, businessId?: string): Promise<Week[]> {
  const thisWeek = monday();
  const from = addDays(thisWeek, -(weeks - 1) * 7);
  const end = addDays(thisWeek, 7);
  // Someone in the business (or in any), and not an admin
  const who = businessId ? Prisma.sql`u."businessId" = ${businessId}` : Prisma.sql`u."role" <> 'SYSTEM_ADMIN'`;
  const rotaOf = businessId ? Prisma.sql`AND r."businessId" = ${businessId}` : Prisma.empty;
  type Row = { week: string; n: number };
  const week = (column: Prisma.Sql) => Prisma.sql`to_char(date_trunc('week', ${column}), 'YYYY-MM-DD') AS week`;

  const [people, newPeople, shifts, unfilled, published, holidays, clockIns] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT ${week(Prisma.sql`d."date"::timestamp`)}, COUNT(DISTINCT d."userId")::int AS n FROM "DailyUse" d JOIN "User" u ON u."id" = d."userId"
      WHERE d."date" >= ${from}::date AND d."date" < ${end}::date AND ${who} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT ${week(Prisma.sql`u."createdAt"`)}, COUNT(*)::int AS n FROM "User" u
      WHERE u."createdAt" >= ${from} AND ${who} GROUP BY 1`,
    prisma.$queryRaw<(Row & { hours: number })[]>`
      SELECT ${week(Prisma.sql`s."date"`)}, COUNT(*)::int AS n, SUM(${HOURS})::float8 AS hours FROM "Shift" s JOIN "Rota" r ON r."id" = s."rotaId"
      WHERE s."date" >= ${from} AND s."date" < ${end} AND s."userId" IS NOT NULL AND r."status" = 'PUBLISHED' ${rotaOf} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT ${week(Prisma.sql`s."date"`)}, COUNT(*)::int AS n FROM "Shift" s JOIN "Rota" r ON r."id" = s."rotaId"
      WHERE s."date" >= ${from} AND s."date" < ${end} AND s."status" = 'AVAILABLE' AND r."status" = 'PUBLISHED' ${rotaOf} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT ${week(Prisma.sql`a."createdAt"`)}, COUNT(*)::int AS n FROM "AuditLog" a JOIN "User" u ON u."id" = a."userId"
      WHERE a."createdAt" >= ${from} AND a."action" = 'PUBLISH' AND a."entity" = 'Rota' AND ${who} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT ${week(Prisma.sql`h."createdAt"`)}, COUNT(*)::int AS n FROM "HolidayRequest" h JOIN "User" u ON u."id" = h."userId"
      WHERE h."createdAt" >= ${from} AND ${who} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT ${week(Prisma.sql`t."clockIn"`)}, COUNT(*)::int AS n FROM "TimeEntry" t JOIN "User" u ON u."id" = t."userId"
      WHERE t."clockIn" >= ${from} AND t."clockIn" < ${end} AND ${who} GROUP BY 1`,
  ]);

  const counts = (rows: Row[]) => new Map(rows.map((r) => [r.week, r.n]));
  const byMetric: Record<Metric, Map<string, number>> = {
    people: counts(people),
    newPeople: counts(newPeople),
    shifts: counts(shifts),
    hours: new Map(shifts.map((r) => [r.week, Math.round(r.hours * 10) / 10])),
    unfilled: counts(unfilled),
    published: counts(published),
    holidays: counts(holidays),
    clockIns: counts(clockIns),
  };
  return Array.from({ length: weeks }, (_, i) => {
    const start = ymd(addDays(from, i * 7));
    return { start, ...(Object.fromEntries(METRICS.map((m) => [m, byMetric[m].get(start) ?? 0])) as Record<Metric, number>) };
  });
}

// ---------- Business by business

export interface BusinessHealth {
  id: string;
  name: string;
  createdAt: Date;
  pausedAt: Date | null;
  stores: number;
  people: number;
  owners: number;
  usedThisWeek: number;
  lastUsed: string | null;
  shiftsThisWeek: number;
  hoursThisWeek: number;
  openShifts: number;
  openSoon: number;
  holidaysWaiting: number;
  holidaysOld: number;
  hasPublished: boolean;
  // The last day of its latest published rota
  scheduledUntil: string | null;
  nextWeekCovered: boolean;
}

export async function businesses(businessId?: string): Promise<BusinessHealth[]> {
  const now = today();
  const start = monday();
  const next = addDays(start, 7);
  return prisma.$queryRaw<BusinessHealth[]>`
    SELECT b."id", b."name", b."createdAt", b."pausedAt",
      (SELECT COUNT(*)::int FROM "Location" l WHERE l."businessId" = b."id") AS "stores",
      (SELECT COUNT(*)::int FROM "User" u WHERE u."businessId" = b."id" AND u."active") AS "people",
      (SELECT COUNT(*)::int FROM "User" u WHERE u."businessId" = b."id" AND u."active" AND u."role" = 'OWNER') AS "owners",
      (SELECT COUNT(DISTINCT d."userId")::int FROM "DailyUse" d JOIN "User" u ON u."id" = d."userId" WHERE u."businessId" = b."id" AND d."date" >= ${start}::date) AS "usedThisWeek",
      (SELECT to_char(MAX(d."date"), 'YYYY-MM-DD') FROM "DailyUse" d JOIN "User" u ON u."id" = d."userId" WHERE u."businessId" = b."id") AS "lastUsed",
      COALESCE(w."shifts", 0)::int AS "shiftsThisWeek",
      COALESCE(w."hours", 0)::float8 AS "hoursThisWeek",
      COALESCE(o."all", 0)::int AS "openShifts",
      COALESCE(o."soon", 0)::int AS "openSoon",
      (SELECT COUNT(*)::int FROM "HolidayRequest" h JOIN "User" u ON u."id" = h."userId" WHERE u."businessId" = b."id" AND h."status" = 'PENDING') AS "holidaysWaiting",
      (SELECT COUNT(*)::int FROM "HolidayRequest" h JOIN "User" u ON u."id" = h."userId" WHERE u."businessId" = b."id" AND h."status" = 'PENDING' AND h."createdAt" < ${addDays(now, -7)}) AS "holidaysOld",
      p."until" IS NOT NULL AS "hasPublished",
      to_char(p."until", 'YYYY-MM-DD') AS "scheduledUntil",
      EXISTS (SELECT 1 FROM "Rota" r WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED' AND r."startDate" < ${addDays(next, 7)} AND r."endDate" >= ${next}) AS "nextWeekCovered"
    FROM "Business" b
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS "shifts", ROUND(SUM(${HOURS})::numeric, 1) AS "hours" FROM "Shift" s JOIN "Rota" r ON r."id" = s."rotaId"
      WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED' AND s."userId" IS NOT NULL AND s."date" >= ${start} AND s."date" < ${next}
    ) w ON true
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS "all", COUNT(*) FILTER (WHERE s."date" < ${addDays(now, 2)}) AS "soon" FROM "Shift" s JOIN "Rota" r ON r."id" = s."rotaId"
      WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED' AND s."status" = 'AVAILABLE' AND s."date" >= ${now}
    ) o ON true
    LEFT JOIN LATERAL (SELECT MAX(r."endDate") AS "until" FROM "Rota" r WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED') p ON true
    ${businessId ? Prisma.sql`WHERE b."id" = ${businessId}` : Prisma.empty}
    ORDER BY b."name"`;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What might want a phone call, most serious first. Paused businesses are quiet on purpose.
export function issuesOf(b: BusinessHealth): string[] {
  if (b.pausedAt) return [];
  const now = today().getTime();
  const ageDays = Math.floor((now - b.createdAt.getTime()) / DAY);
  const quietDays = b.lastUsed ? Math.round((now - Date.parse(b.lastUsed)) / DAY) : null;
  const issues: string[] = [];
  if (!b.owners) issues.push("No owner who can sign in");
  if (quietDays === null) {
    if (ageDays >= 3) issues.push("No one has used it yet");
  } else if (quietDays >= 14) issues.push(`No one has used it for ${quietDays} days`);
  if (ageDays >= 3 && !b.stores) issues.push("Not set up: no stores");
  else if (ageDays >= 3 && !b.hasPublished) issues.push("Has never published a rota");
  // Only for those still using it: the others already say they've gone quiet
  else if (b.hasPublished && !b.nextWeekCovered && quietDays !== null && quietDays < 14) issues.push("No rota published for next week");
  if (b.openSoon) issues.push(`${count(b.openSoon, "open shift")} today or tomorrow`);
  if (b.holidaysOld) issues.push(`${count(b.holidaysOld, "holiday request")} waiting over a week`);
  return issues;
}

export async function needsAttention() {
  const rows = await businesses();
  return rows.map((b) => ({ id: b.id, name: b.name, issues: issuesOf(b) })).filter((b) => b.issues.length);
}

// ---------- What gets used

async function extras(businessId?: string) {
  const all = await prisma.business.findMany({ where: { ...(businessId && { id: businessId }) }, select: { id: true, features: true } });
  const recently = addDays(today(), -28);
  const ids = async (rows: Promise<{ businessId: string | null }[]>) => new Set((await rows).map((r) => r.businessId));
  const [roles, timesheets, wages, availability, stores] = await Promise.all([
    ids(prisma.category.findMany({ where: { OR: [{ users: { some: {} } }, { shifts: { some: {} } }] }, distinct: ["businessId"], select: { businessId: true } })),
    ids(prisma.user.findMany({ where: { timeEntries: { some: { clockIn: { gte: recently } } } }, distinct: ["businessId"], select: { businessId: true } })),
    ids(prisma.user.findMany({ where: { payRates: { some: {} } }, distinct: ["businessId"], select: { businessId: true } })),
    ids(prisma.user.findMany({ where: { availability: { some: {} } }, distinct: ["businessId"], select: { businessId: true } })),
    prisma.location.groupBy({ by: ["businessId"], _count: { _all: true } }).then((rows) => new Set(rows.filter((r) => r._count._all > 1).map((r) => r.businessId))),
  ]);
  // Looking at a report isn't recorded, so there's no saying who uses those
  const using: Record<string, Set<string | null> | null> = { ROLES: roles, TIMESHEETS: timesheets, WAGES: wages, AVAILABILITY: availability, MULTI_STORE: stores, REPORTS: null };
  return FEATURES.map((id) => {
    const on = all.filter((b) => b.features.includes(id));
    const users = using[id];
    return { id, on: on.length, using: users ? on.filter((b) => users.has(b.id)).length : null };
  });
}

async function reach(businessId?: string) {
  const where: Prisma.UserWhereInput = { active: true, role: { not: "SYSTEM_ADMIN" }, ...(businessId && { businessId }) };
  const [people, last28Days, app, alerts, calendar, photo] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.count({ where: { ...where, dailyUse: { some: { date: { gte: addDays(today(), -27) } } } } }),
    prisma.user.count({ where: { ...where, appDevices: { some: {} } } }),
    prisma.user.count({ where: { ...where, OR: [{ pushTokens: { some: {} } }, { appDevices: { some: { apnsToken: { not: null } } } }] } }),
    prisma.user.count({ where: { ...where, calendarToken: { not: null } } }),
    prisma.user.count({ where: { ...where, photo: { isNot: null } } }),
  ]);
  return { people, last28Days, app, alerts, calendar, photo };
}

export async function stats(weeks: number, businessId?: string) {
  const [byWeek, rows, used, people] = await Promise.all([weekly(weeks, businessId), businesses(businessId), extras(businessId), reach(businessId)]);
  return { weeks: byWeek, businesses: rows.map((b) => ({ ...b, issues: issuesOf(b) })), extras: used, reach: people };
}

// ---------- When people last used it

export async function lastUsed(): Promise<Record<string, string>> {
  const rows = await prisma.dailyUse.groupBy({ by: ["userId"], _max: { date: true } });
  return Object.fromEntries(rows.map((r) => [r.userId, ymd(r._max.date!)]));
}

// ---------- Waiting on someone, in every business

const WAITING_LIMIT = 300;

export async function waiting() {
  const now = today();
  const business = { select: { id: true, name: true } } as const;
  const [holidays, shifts, rotas] = await Promise.all([
    prisma.holidayRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { date: "asc" },
      take: WAITING_LIMIT,
      select: { id: true, userId: true, status: true, date: true, reason: true, createdAt: true, user: { select: { id: true, firstName: true, lastName: true, location: { select: { name: true } }, business } } },
    }),
    prisma.shift.findMany({
      where: { date: { gte: now }, status: "AVAILABLE", rota: { status: "PUBLISHED" } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: WAITING_LIMIT,
      select: { id: true, date: true, startTime: true, endTime: true, location: true, rota: { select: { location: { select: { name: true } }, business } } },
    }),
    prisma.rota.findMany({
      where: { status: "DRAFT", endDate: { gte: now } },
      orderBy: { startDate: "asc" },
      take: WAITING_LIMIT,
      select: { id: true, name: true, startDate: true, endDate: true, updatedAt: true, location: { select: { name: true } }, business, _count: { select: { shifts: true } } },
    }),
  ]);
  return { holidays, shifts, rotas };
}
