import prisma from "../lib/db.js";

// How much each business uses Rota, for the system admin: who needs a hand, who's setting up, and what's waiting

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

// ---------- Business by business

interface BusinessHealth {
  id: string;
  name: string;
  createdAt: Date;
  pausedAt: Date | null;
  closed: boolean;
  stores: number;
  people: number;
  owners: number;
  lastUsed: string | null;
  openShifts: number;
  openSoon: number;
  holidaysWaiting: number;
  holidaysOld: number;
  hasPublished: boolean;
  // The last day of its latest published rota
  scheduledUntil: string | null;
  nextWeekCovered: boolean;
}

async function businesses(): Promise<BusinessHealth[]> {
  const now = today();
  const start = monday();
  const next = addDays(start, 7);
  return prisma.$queryRaw<BusinessHealth[]>`
    SELECT b."id", b."name", b."createdAt", b."pausedAt",
      (b."pausedAt" IS NOT NULL OR (b."closeAfterTrial" AND b."trialEndsOn" < ${now}::date AND b."paidUntil" IS NULL)) AS "closed",
      (SELECT COUNT(*)::int FROM "Location" l WHERE l."businessId" = b."id") AS "stores",
      (SELECT COUNT(*)::int FROM "User" u WHERE u."businessId" = b."id" AND u."active") AS "people",
      (SELECT COUNT(*)::int FROM "User" u WHERE u."businessId" = b."id" AND u."active" AND u."role" = 'OWNER') AS "owners",
      (SELECT to_char(MAX(d."date"), 'YYYY-MM-DD') FROM "DailyUse" d JOIN "User" u ON u."id" = d."userId" WHERE u."businessId" = b."id") AS "lastUsed",
      COALESCE(o."all", 0)::int AS "openShifts",
      COALESCE(o."soon", 0)::int AS "openSoon",
      (SELECT COUNT(*)::int FROM "HolidayRequest" h JOIN "User" u ON u."id" = h."userId" WHERE u."businessId" = b."id" AND h."status" = 'PENDING') AS "holidaysWaiting",
      (SELECT COUNT(*)::int FROM "HolidayRequest" h JOIN "User" u ON u."id" = h."userId" WHERE u."businessId" = b."id" AND h."status" = 'PENDING' AND h."createdAt" < ${addDays(now, -7)}) AS "holidaysOld",
      p."until" IS NOT NULL AS "hasPublished",
      to_char(p."until", 'YYYY-MM-DD') AS "scheduledUntil",
      EXISTS (SELECT 1 FROM "Rota" r WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED' AND r."startDate" < ${addDays(next, 7)} AND r."endDate" >= ${next}) AS "nextWeekCovered"
    FROM "Business" b
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS "all", COUNT(*) FILTER (WHERE s."date" < ${addDays(now, 2)}) AS "soon" FROM "Shift" s JOIN "Rota" r ON r."id" = s."rotaId"
      WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED' AND s."status" = 'AVAILABLE' AND s."date" >= ${now}
    ) o ON true
    LEFT JOIN LATERAL (SELECT MAX(r."endDate") AS "until" FROM "Rota" r WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED') p ON true
    WHERE b."deletedAt" IS NULL
    ORDER BY b."name"`;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What might want a phone call, most serious first. Closed businesses are quiet on purpose, and
// ones still setting up have their own list.
function issuesOf(b: BusinessHealth): string[] {
  if (b.closed) return [];
  const now = today().getTime();
  const quietDays = b.lastUsed ? Math.round((now - Date.parse(b.lastUsed)) / DAY) : null;
  const issues: string[] = [];
  if (!b.owners) issues.push("No owner who can sign in");
  if (quietDays !== null && quietDays >= 14) issues.push(`No one has used it for ${quietDays} days`);
  // Only for those still using it: the others already say they've gone quiet
  if (b.hasPublished && !b.nextWeekCovered && quietDays !== null && quietDays < 14) issues.push("No rota published for next week");
  if (b.openSoon) issues.push(`${count(b.openSoon, "open shift")} today or tomorrow`);
  if (b.holidaysOld) issues.push(`${count(b.holidaysOld, "holiday request")} waiting over a week`);
  return issues;
}

export async function needsAttention() {
  const rows = await businesses();
  return rows.map((b) => ({ id: b.id, name: b.name, issues: issuesOf(b) })).filter((b) => b.issues.length);
}

// ---------- Getting set up

export const SETUP_STEPS = ["ownerIn", "store", "staff", "staffIn", "rota", "published"] as const;
export type Setup = Record<(typeof SETUP_STEPS)[number], boolean>;

// How far each business has got: the owner signed in, a store, staff, staff signed in, a rota, and publishing one
export async function setups(businessId?: string) {
  const rows = await prisma.$queryRaw<({ id: string; name: string; createdAt: Date; pausedAt: Date | null } & Setup)[]>`
    SELECT b."id", b."name", b."createdAt", b."pausedAt",
      EXISTS (SELECT 1 FROM "User" u JOIN "DailyUse" d ON d."userId" = u."id" WHERE u."businessId" = b."id" AND u."role" = 'OWNER' AND u."deletedAt" IS NULL) AS "ownerIn",
      EXISTS (SELECT 1 FROM "Location" l WHERE l."businessId" = b."id") AS "store",
      EXISTS (SELECT 1 FROM "User" u WHERE u."businessId" = b."id" AND u."role" <> 'OWNER' AND u."deletedAt" IS NULL) AS "staff",
      EXISTS (SELECT 1 FROM "User" u JOIN "DailyUse" d ON d."userId" = u."id" WHERE u."businessId" = b."id" AND u."role" <> 'OWNER' AND u."deletedAt" IS NULL) AS "staffIn",
      EXISTS (SELECT 1 FROM "Rota" r WHERE r."businessId" = b."id") AS "rota",
      EXISTS (SELECT 1 FROM "Rota" r WHERE r."businessId" = b."id" AND r."status" = 'PUBLISHED') AS "published"
    FROM "Business" b WHERE b."deletedAt" IS NULL ORDER BY b."createdAt" DESC`;
  return rows
    .filter((r) => !businessId || r.id === businessId)
    .map(({ id, name, createdAt, pausedAt, ...steps }) => ({ id, name, createdAt, pausedAt, steps: steps as Setup, done: SETUP_STEPS.filter((s) => steps[s]).length }));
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
      where: { date: { gte: now }, status: "AVAILABLE", rota: { status: "PUBLISHED", business: { deletedAt: null } } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: WAITING_LIMIT,
      select: { id: true, date: true, startTime: true, endTime: true, location: true, rota: { select: { location: { select: { name: true } }, business } } },
    }),
    prisma.rota.findMany({
      where: { status: "DRAFT", endDate: { gte: now }, business: { deletedAt: null } },
      orderBy: { startDate: "asc" },
      take: WAITING_LIMIT,
      select: { id: true, name: true, startDate: true, endDate: true, updatedAt: true, location: { select: { name: true } }, business, _count: { select: { shifts: true } } },
    }),
  ]);
  return { holidays, shifts, rotas };
}
