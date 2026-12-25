import type { Prisma } from "@prisma/client";
import prisma from "../lib/db.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../lib/errors.js";
import { notFinished, ukNow } from "../lib/ukTime.js";
import { assertEmailFree } from "../lib/email.js";
import { assertRoom } from "./plan.service.js";
import { deleteBusiness, normaliseName } from "./business.service.js";
import { removeForGood } from "./user.service.js";
import logger from "../lib/logger.js";

// Where people and businesses go when the system admin deletes them: gone from everywhere (lib/bin.ts) and
// signed out, but kept for 30 days in case it was a mistake.

const DAY = 86_400_000;
export const BIN_DAYS = 30;

interface BinInfo {
  // Theirs, which is freed up for someone else meanwhile
  email: string;
  by: string;
  wasActive: boolean;
  // Coming shifts that were opened up, to give back if no one has taken them
  shifts?: string[];
  // Those of them that were additional shifts
  additional?: string[];
  // They went with their business, so they come back with it
  withBusiness?: boolean;
}
const infoOf = (u: { binInfo: Prisma.JsonValue }) => u.binInfo as unknown as BinInfo;

export async function binPerson(id: string, by: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { role: true, email: true, active: true, firstName: true, lastName: true } });
  if (!user) throw new NotFoundError("User");
  if (user.role === "SYSTEM_ADMIN") throw new ForbiddenError("Cannot delete a system admin");
  await prisma.$transaction(async (tx) => {
    const coming = await tx.shift.findMany({
      where: { userId: id, date: { gte: ukNow().start }, status: { not: "AVAILABLE" }, timeEntries: { none: {} } },
      select: { id: true, date: true, startTime: true, endTime: true, status: true },
    });
    const opened = coming.filter((s) => notFinished(s));
    const shifts = opened.map((s) => s.id);
    await tx.shift.updateMany({ where: { id: { in: shifts } }, data: { userId: null, status: "AVAILABLE", crossStoreStatus: "NONE", requestedById: null } });
    await tx.session.deleteMany({ where: { userId: id } });
    await tx.appDevice.deleteMany({ where: { userId: id } });
    await tx.pushToken.deleteMany({ where: { userId: id } });
    const info: BinInfo = { email: user.email, by, wasActive: user.active, shifts, additional: opened.filter((s) => s.status === "ADDITIONAL").map((s) => s.id) };
    await tx.user.update({ where: { id }, data: { deletedAt: new Date(), active: false, signedOutAt: new Date(), email: `bin:${id}:${user.email}`, binInfo: info as unknown as Prisma.InputJsonValue } });
  });
  return { name: `${user.firstName} ${user.lastName}` };
}

export async function binBusiness(id: string, confirmName: string, by: string) {
  const business = await prisma.business.findUnique({ where: { id }, select: { name: true, _count: { select: { users: { where: { deletedAt: null } }, locations: true, rotas: true } } } });
  if (!business) throw new NotFoundError("Business");
  if (normaliseName(confirmName) !== normaliseName(business.name)) throw new AppError(400, "The name you typed doesn't match the business name");
  if (await prisma.user.count({ where: { businessId: id, role: "SYSTEM_ADMIN" } })) throw new ConflictError("A system admin account belongs to this business, so it can't be deleted");
  const people = { user: { businessId: id } };
  await prisma.$transaction([
    prisma.session.deleteMany({ where: people }),
    prisma.appDevice.deleteMany({ where: people }),
    prisma.pushToken.deleteMany({ where: people }),
    prisma.$executeRaw`
      UPDATE "User" SET "binInfo" = jsonb_build_object('email', "email", 'by', ${by}::text, 'wasActive', "active", 'withBusiness', true),
        "email" = 'bin:' || "id" || ':' || "email", "active" = false, "deletedAt" = ${new Date()}, "signedOutAt" = ${new Date()}
      WHERE "businessId" = ${id} AND "deletedAt" IS NULL`,
    prisma.business.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: by } }),
  ]);
  return { name: business.name, people: business._count.users, stores: business._count.locations, rotas: business._count.rotas };
}

const daysLeft = (at: Date) => Math.max(0, Math.ceil((at.getTime() + BIN_DAYS * DAY - Date.now()) / DAY));

export async function listBin() {
  const [businesses, people] = await Promise.all([
    prisma.business.findMany({ where: { deletedAt: { not: null } }, orderBy: { deletedAt: "desc" }, select: { id: true, name: true, deletedAt: true, deletedBy: true, users: { select: { binInfo: true } } } }),
    prisma.user.findMany({
      where: { deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      select: { id: true, firstName: true, lastName: true, role: true, isAssistantManager: true, deletedAt: true, binInfo: true, business: { select: { name: true } } },
    }),
  ]);
  return {
    businesses: businesses.map((b) => ({ id: b.id, name: b.name, deletedAt: b.deletedAt!, by: b.deletedBy, people: b.users.length, daysLeft: daysLeft(b.deletedAt!) })),
    people: people
      .filter((p) => !infoOf(p).withBusiness)
      .map(({ binInfo: _info, business, ...p }) => ({ ...p, business: business?.name ?? null, email: infoOf({ binInfo: _info }).email, by: infoOf({ binInfo: _info }).by, daysLeft: daysLeft(p.deletedAt!) })),
  };
}

async function binnedPerson(id: string) {
  const user = await prisma.user.findUnique({
    where: { id, deletedAt: { not: null } },
    select: { id: true, firstName: true, lastName: true, role: true, businessId: true, locationId: true, binInfo: true, business: { select: { name: true, deletedAt: true } } },
  });
  if (!user) throw new NotFoundError("Person");
  return user;
}

export async function restorePerson(id: string) {
  const user = await binnedPerson(id);
  const info = infoOf(user);
  if (user.business?.deletedAt) throw new AppError(400, `Put ${user.business.name} back first: it's in the bin too`);
  await assertEmailFree(info.email);
  if (info.wasActive) await assertRoom(user.businessId);
  if (user.role === "MANAGER" && info.wasActive && user.locationId) {
    const other = await prisma.user.findFirst({ where: { role: "MANAGER", locationId: user.locationId, active: true }, select: { firstName: true, lastName: true } });
    if (other) throw new AppError(400, `${other.firstName} ${other.lastName} manages their store now. Change that first.`);
  }
  const shifts = await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { deletedAt: null, active: info.wasActive, email: info.email } });
    await tx.$executeRaw`UPDATE "User" SET "binInfo" = NULL WHERE "id" = ${id}`;
    if (!info.wasActive || !info.shifts?.length) return 0;
    const free = { userId: null, status: "AVAILABLE" as const, date: { gte: ukNow().start } };
    const additional = await tx.shift.updateMany({ where: { ...free, id: { in: info.additional ?? [] } }, data: { userId: id, status: "ADDITIONAL" } });
    const assigned = await tx.shift.updateMany({ where: { ...free, id: { in: info.shifts } }, data: { userId: id, status: "ASSIGNED" } });
    return additional.count + assigned.count;
  });
  return { name: `${user.firstName} ${user.lastName}`, shifts };
}

export async function restoreBusiness(id: string) {
  const business = await prisma.business.findUnique({ where: { id, deletedAt: { not: null } }, select: { name: true } });
  if (!business) throw new NotFoundError("Business");
  const people = (await prisma.user.findMany({ where: { businessId: id, deletedAt: { not: null } }, select: { id: true, firstName: true, lastName: true, binInfo: true } })).filter((p) => infoOf(p).withBusiness);
  const emails = people.map((p) => infoOf(p).email.toLowerCase());
  const taken = emails.length ? await prisma.$queryRaw<{ email: string }[]>`SELECT "email" FROM "User" WHERE LOWER("email") = ANY(${emails}) LIMIT 3` : [];
  if (taken.length) throw new ConflictError(`${taken.map((t) => t.email).join(", ")} ${taken.length === 1 ? "is" : "are"} used by someone else now. Change that first.`);
  await prisma.$transaction([
    prisma.$executeRaw`
      UPDATE "User" SET "email" = "binInfo"->>'email', "active" = ("binInfo"->>'wasActive')::boolean, "deletedAt" = NULL, "binInfo" = NULL
      WHERE "businessId" = ${id} AND "deletedAt" IS NOT NULL AND ("binInfo"->>'withBusiness')::boolean IS TRUE`,
    prisma.business.update({ where: { id }, data: { deletedAt: null, deletedBy: null } }),
  ]);
  return { name: business.name, people: people.length };
}

export async function deletePersonForGood(id: string) {
  const user = await binnedPerson(id);
  await removeForGood(id);
  return { name: `${user.firstName} ${user.lastName}` };
}

export async function deleteBusinessForGood(id: string, confirmName: string) {
  if (!(await prisma.business.findUnique({ where: { id, deletedAt: { not: null } }, select: { id: true } }))) throw new NotFoundError("Business");
  return deleteBusiness(id, confirmName);
}

// What's been in the bin for 30 days goes
export async function emptyOld() {
  const before = new Date(Date.now() - BIN_DAYS * DAY);
  const businesses = await prisma.business.findMany({ where: { deletedAt: { lt: before } }, select: { id: true, name: true } });
  for (const b of businesses) await deleteBusiness(b.id, b.name).catch((err) => logger.error(err, `Couldn't empty ${b.id} from the bin`));
  const people = await prisma.user.findMany({ where: { deletedAt: { lt: before } }, select: { id: true, binInfo: true } });
  for (const p of people) if (!infoOf(p).withBusiness) await removeForGood(p.id).catch((err) => logger.error(err, `Couldn't empty ${p.id} from the bin`));
  return businesses.length + people.length;
}
