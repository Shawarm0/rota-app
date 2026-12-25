import { Prisma, Role } from "@prisma/client";
import type { Request } from "express";
import prisma from "../lib/db.js";
import { env } from "../config/env.js";
import { AppError, ForbiddenError, NotFoundError } from "../lib/errors.js";
import { SIGN_IN_AS_HOURS, signSignInAsToken } from "../lib/jwt.js";
import { getAccess } from "../middleware/authorize.js";
import { sendPush } from "./push.service.js";
import { randomUUID } from "crypto";
import { needsAttention, setups, SETUP_STEPS } from "./usage.service.js";
import { havingTrouble, signInsOf } from "./signIn.service.js";
import { businessBilling, money } from "./plan.service.js";
import * as userService from "./user.service.js";
import * as locationService from "./location.service.js";
import { term } from "../lib/terms.js";

// Everything only a system admin can see or do, across every business

const DAY = 86_400_000;
// Sign-ins last 7 days and each use pushes the end back, so the latest end minus 7 days is when it was last used
const SESSION_DAYS = 7;
const lastUsed = (expiresAt: Date | null | undefined) =>
  expiresAt ? new Date(Math.min(Date.now(), expiresAt.getTime() - SESSION_DAYS * DAY)).toISOString() : null;

function today() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// Monday to Sunday of the current week
function thisWeek() {
  const start = today();
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return { start, end: new Date(start.getTime() + 7 * DAY) };
}

const personSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  isAssistantManager: true,
  active: true,
  phone: true,
  businessId: true,
  location: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

// ---------- Overview

export async function overview() {
  const { start } = thisWeek();
  const live = { business: { deletedAt: null } };
  const [businesses, stores, roles, usedToday, usedThisWeek, openShifts, pendingHolidays, draftRotas, recent, attention, setup, trouble, coming] = await Promise.all([
    prisma.business.count(),
    prisma.location.count({ where: live }),
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
    prisma.dailyUse.count({ where: { date: today() } }),
    prisma.dailyUse.findMany({ where: { date: { gte: start } }, distinct: ["userId"], select: { userId: true } }),
    prisma.shift.count({ where: { date: { gte: today() }, status: "AVAILABLE", rota: { status: "PUBLISHED", ...live } } }),
    prisma.holidayRequest.count({ where: { status: "PENDING" } }),
    prisma.rota.count({ where: { status: "DRAFT", endDate: { gte: today() }, ...live } }),
    activity({ limit: 8 }),
    needsAttention(),
    setups(),
    havingTrouble(),
    money(),
  ]);
  const byRole = Object.fromEntries(roles.map((r) => [r.role, r._count._all])) as Partial<Record<Role, number>>;
  const { businesses: bills, ...totals } = coming;
  return {
    businesses,
    stores,
    people: (byRole.OWNER ?? 0) + (byRole.MANAGER ?? 0) + (byRole.EMPLOYEE ?? 0),
    owners: byRole.OWNER ?? 0,
    managers: byRole.MANAGER ?? 0,
    employees: byRole.EMPLOYEE ?? 0,
    usedToday,
    usedThisWeek: usedThisWeek.length,
    openShifts,
    pendingHolidays,
    draftRotas,
    recent: recent.items,
    attention,
    setup: setup.filter((s) => s.done < SETUP_STEPS.length && !s.pausedAt),
    trouble,
    money: totals,
    // Late, or their trial is over or nearly
    chase: bills.filter((b) => !b.pausedAt && (b.status === "OVERDUE" || b.status === "TRIAL_ENDED" || b.status === "UNPAID" || (b.status === "TRIAL" && b.trialEndsOn!.getTime() - today().getTime() <= 7 * DAY))),
  };
}

// ---------- Search everything

export async function search(q: string) {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return { people: [], businesses: [], stores: [], bin: [] };
  const like = (w: string) => ({ contains: w, mode: "insensitive" as const });
  const byName: Prisma.UserWhereInput = { AND: words.map((w) => ({ OR: [{ firstName: like(w) }, { lastName: like(w) }, { email: like(w) }, { business: { name: like(w) } }, { location: { name: like(w) } }] })) };
  // Numbers are found however they were typed: 07700 900123, +447700900123
  const digits = q.replace(/\D/g, "").replace(/^(44|0)/, "");
  const phoneIds = digits.length >= 4 && !/[a-z@]/i.test(q) ? await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE regexp_replace("phone", '\\D', '', 'g') LIKE ${`%${digits}%`} LIMIT 20` : [];
  const [people, businesses, stores, bin] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [byName, { id: { in: phoneIds.map((p) => p.id) } }], role: { not: "SYSTEM_ADMIN" } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      take: 30,
      select: { ...personSelect, business: { select: { name: true } } },
    }),
    prisma.business.findMany({ where: { AND: words.map((w) => ({ name: like(w) })) }, orderBy: { name: "asc" }, take: 6, select: { id: true, name: true, pausedAt: true, _count: { select: { users: { where: { deletedAt: null } } } } } }),
    prisma.location.findMany({ where: { business: { deletedAt: null }, AND: words.map((w) => ({ OR: [{ name: like(w) }, { business: { name: like(w) } }], })), OR: words.map((w) => ({ name: like(w) })) }, orderBy: { name: "asc" }, take: 6, select: { id: true, name: true, business: { select: { id: true, name: true } } } }),
    prisma.user.findMany({ where: { ...byName, deletedAt: { not: null } }, take: 4, select: { id: true, firstName: true, lastName: true, business: { select: { name: true } } } }),
  ]);
  // People whose own name or email matches come before those found by where they work
  const direct = (p: (typeof people)[number]) => words.every((w) => `${p.firstName} ${p.lastName} ${p.email} ${p.phone ?? ""}`.toLowerCase().includes(w.toLowerCase()));
  return { people: people.sort((a, b) => Number(direct(b)) - Number(direct(a))).slice(0, 8), businesses, stores, bin };
}

// ---------- Activity everywhere

export async function activity(q: { businessId?: string; userId?: string; action?: string; before?: string; limit?: number }) {
  const take = Math.min(Math.max(q.limit ?? 50, 1), 200);
  const where: Prisma.AuditLogWhereInput = {
    ...(q.businessId && { user: { businessId: q.businessId } }),
    ...(q.userId && { userId: q.userId }),
    ...(q.action && { action: q.action }),
    ...(q.before && { createdAt: { lt: new Date(q.before) } }),
  };
  const rows = await prisma.auditLog.findMany({
    where,
    include: { user: { select: { id: true, firstName: true, lastName: true, role: true, business: { select: { id: true, name: true } } } } },
    orderBy: { createdAt: "desc" },
    take: take + 1,
  });
  const items = rows.slice(0, take);
  // Things done by an admin signed in as someone: name the admin
  const adminIds = [
    ...new Set(items.map((i) => (i.details as { impersonatedBy?: unknown } | null)?.impersonatedBy).filter((v): v is string => typeof v === "string")),
  ];
  const admins = adminIds.length
    ? await prisma.user.findMany({ where: { id: { in: adminIds } }, select: { id: true, firstName: true, lastName: true } })
    : [];
  return {
    items: items.map((i) => ({
      ...i,
      impersonatedBy: admins.find((a) => a.id === (i.details as { impersonatedBy?: string } | null)?.impersonatedBy) ?? null,
    })),
    more: rows.length > take,
  };
}

export async function activityActions() {
  const rows = await prisma.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } });
  return rows.map((r) => r.action);
}

// ---------- A business in full

async function assertBusiness(id: string) {
  const business = await prisma.business.findUnique({ where: { id }, select: { id: true, name: true, createdAt: true, features: true, pausedAt: true, sharedStaff: true, adminNotes: true } });
  if (!business) throw new NotFoundError("Business");
  return business;
}

export async function businessDetail(id: string) {
  const business = await assertBusiness(id);
  const now = new Date();
  const [stores, people, rotas, sessions, pendingHolidays, openShifts, upcomingShifts, templates, categories, billing, setup] = await Promise.all([
    prisma.location.findMany({
      where: { businessId: id },
      orderBy: { name: "asc" },
      select: { id: true, name: true, createdAt: true, _count: { select: { users: { where: { deletedAt: null } }, rotas: true } } },
    }),
    prisma.user.findMany({ where: { businessId: id }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], select: personSelect }),
    prisma.rota.findMany({
      where: { businessId: id },
      orderBy: { startDate: "desc" },
      take: 12,
      select: { id: true, name: true, startDate: true, endDate: true, status: true, location: { select: { name: true } }, _count: { select: { shifts: true } } },
    }),
    prisma.session.groupBy({ by: ["userId"], where: { user: { businessId: id }, expiresAt: { gt: now } }, _max: { expiresAt: true } }),
    prisma.holidayRequest.count({ where: { status: "PENDING", user: { businessId: id } } }),
    prisma.shift.count({ where: { date: { gte: today() }, status: "AVAILABLE", rota: { businessId: id, status: "PUBLISHED" } } }),
    prisma.shift.count({ where: { date: { gte: today() }, userId: { not: null }, rota: { businessId: id, status: "PUBLISHED" } } }),
    prisma.shiftTemplate.count({ where: { businessId: id } }),
    prisma.category.count({ where: { businessId: id } }),
    businessBilling(id),
    setups(id),
  ]);
  return {
    ...business,
    billing,
    setup: setup[0]?.steps ?? null,
    stores,
    people: people.map((p) => ({ ...p, lastActiveAt: lastUsed(sessions.find((s) => s.userId === p.id)?._max.expiresAt) })),
    rotas,
    counts: { pendingHolidays, openShifts, upcomingShifts, templates, categories },
  };
}

// Everything the business has, as one file (no passwords or secret links)
export async function exportBusiness(id: string) {
  // The admin's own notes stay out of a file that may be handed to the business
  const { adminNotes: _notes, ...business } = await assertBusiness(id);
  const [stores, people, categories, templates, rotas, holidays] = await Promise.all([
    prisma.location.findMany({ where: { businessId: id }, orderBy: { name: "asc" } }),
    prisma.user.findMany({
      where: { businessId: id },
      select: { ...personSelect, categoryId: true, createdAt: true, workStores: { select: { locationId: true } } },
    }),
    prisma.category.findMany({ where: { businessId: id }, include: { needs: true, alsoUsers: { select: { userId: true } } } }),
    prisma.shiftTemplate.findMany({ where: { businessId: id } }),
    prisma.rota.findMany({ where: { businessId: id }, orderBy: { startDate: "asc" }, include: { shifts: true } }),
    prisma.holidayRequest.findMany({ where: { user: { businessId: id } }, orderBy: { date: "asc" } }),
  ]);
  return { exportedAt: new Date().toISOString(), business, stores, people, categories, templates, rotas, holidays };
}

export async function createStore(businessId: string, name: string) {
  await assertBusiness(businessId);
  return locationService.createLocation(businessId, name.trim());
}

async function findStore(id: string) {
  const store = await prisma.location.findUnique({ where: { id }, select: { id: true, name: true, businessId: true } });
  if (!store) throw new NotFoundError(term.Store);
  return store;
}

export async function renameStore(id: string, name: string) {
  const store = await findStore(id);
  const renamed = await locationService.updateLocation(id, name.trim(), store.businessId);
  return { ...renamed, previousName: store.name };
}

export async function deleteStore(id: string) {
  const store = await findStore(id);
  await locationService.deleteLocation(id, store.businessId);
  return store;
}

// Everyone in the business goes back to the sign-in page within a few minutes
export async function signOutBusiness(businessId: string) {
  const business = await assertBusiness(businessId);
  // Phones with the iOS app too, so they stop getting the business's notifications
  const [{ count }, devices] = await prisma.$transaction([
    prisma.session.deleteMany({ where: { user: { businessId } } }),
    prisma.appDevice.deleteMany({ where: { user: { businessId } } }),
  ]);
  return { sessions: count, devices: devices.count, business: business.name };
}

// Pausing keeps everything but stops everyone in the business signing in; it's checked on every request, so it
// takes effect at once. Their sign-ins are kept, so resuming puts them back where they were.
export async function setPaused(businessId: string, paused: boolean) {
  await assertBusiness(businessId);
  return prisma.business.update({ where: { id: businessId }, data: { pausedAt: paused ? new Date() : null }, select: { id: true, name: true, pausedAt: true } });
}

export async function setNotes(businessId: string, notes: string) {
  await assertBusiness(businessId);
  return prisma.business.update({ where: { id: businessId }, data: { adminNotes: notes || null }, select: { id: true, name: true, adminNotes: true } });
}

// ---------- Several people at once

export type BulkAction = "deactivate" | "reactivate" | "sign-out";

export async function bulk(ids: string[], action: BulkAction) {
  // Admins are looked after one at a time, and those already as asked are left alone
  const people = await prisma.user.findMany({
    where: { id: { in: ids }, role: { not: "SYSTEM_ADMIN" }, ...(action === "deactivate" && { active: true }), ...(action === "reactivate" && { active: false }) },
    select: { id: true, firstName: true, lastName: true },
  });
  const run = { deactivate: userService.disableUser, reactivate: userService.enableUser, "sign-out": userService.signOutEverywhere }[action];
  for (const p of people) await run(p.id);
  return { count: people.length, names: people.map((p) => `${p.firstName} ${p.lastName}`) };
}

// ---------- A person in full

export async function personDetail(id: string) {
  const now = new Date();
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      ...personSelect,
      createdAt: true,
      mutedAlerts: true,
      calendarToken: true,
      twoStepOnAt: true,
      business: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, color: true } },
      workStores: { select: { location: { select: { id: true, name: true } } } },
      storeAccess: { select: { canEdit: true, location: { select: { id: true, name: true } } } },
    },
  });
  if (!user) throw new NotFoundError("User");
  const [sessions, phones, upcomingShifts, holidays, recent] = await Promise.all([
    prisma.session.findMany({ where: { userId: id, expiresAt: { gt: now } }, orderBy: { expiresAt: "desc" }, select: { id: true, createdAt: true, expiresAt: true } }),
    prisma.pushToken.count({ where: { userId: id } }),
    prisma.shift.findMany({
      where: { userId: id, date: { gte: today() } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 10,
      select: { id: true, date: true, startTime: true, endTime: true, location: true, status: true, rota: { select: { status: true, location: { select: { name: true } } } } },
    }),
    prisma.holidayRequest.findMany({ where: { userId: id }, orderBy: { date: "desc" }, take: 10, select: { id: true, date: true, status: true, reason: true } }),
    activity({ userId: id, limit: 15 }),
  ]);
  const { calendarToken, twoStepOnAt, ...rest } = user;
  return {
    ...rest,
    twoStep: !!twoStepOnAt,
    signIns: await signInsOf(id),
    hasCalendarFeed: !!calendarToken,
    lastActiveAt: lastUsed(sessions[0]?.expiresAt),
    sessions: sessions.map((s) => ({ id: s.id, signedInAt: s.createdAt, lastUsedAt: lastUsed(s.expiresAt) })),
    phones,
    upcomingShifts,
    holidays,
    activity: recent.items,
  };
}

// Owner, store manager or employee, and their home store
export async function setRole(id: string, input: { role: "OWNER" | "MANAGER" | "EMPLOYEE"; locationId?: string | null; isAssistantManager?: boolean }) {
  const user = await prisma.user.findUnique({ where: { id }, select: { role: true, businessId: true } });
  if (!user) throw new NotFoundError("User");
  if (user.role === "SYSTEM_ADMIN" || !user.businessId) throw new ForbiddenError("Admins don't have a role in a business");

  const locationId = input.locationId || null;
  if (locationId && !(await prisma.location.findFirst({ where: { id: locationId, businessId: user.businessId } }))) {
    throw new AppError(400, `That ${term.store} isn't in their business`);
  }
  if (input.role !== "OWNER" && !locationId) throw new AppError(400, `Choose their ${term.store}`);
  if (user.role === "OWNER" && input.role !== "OWNER") {
    const others = await prisma.user.count({ where: { businessId: user.businessId, role: "OWNER", active: true, id: { not: id } } });
    if (!others) throw new AppError(400, "The business needs another owner first");
  }
  return prisma.user.update({
    where: { id },
    data: {
      role: input.role,
      locationId,
      isAssistantManager: input.role === "EMPLOYEE" && !!input.isAssistantManager,
    },
    select: personSelect,
  });
}

export async function endSession(id: string) {
  const session = await prisma.session.findUnique({ where: { id }, select: { userId: true, user: { select: { firstName: true, lastName: true } } } });
  if (!session) throw new NotFoundError("Session");
  await prisma.session.delete({ where: { id } });
  return { userId: session.userId, name: `${session.user.firstName} ${session.user.lastName}` };
}

// ---------- Sign in as

export async function signInAs(adminId: string, targetId: string) {
  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      role: true,
      isAssistantManager: true,
      businessId: true,
      locationId: true,
      location: { select: { id: true, name: true } },
      active: true,
      phone: true,
      mutedAlerts: true,
      calendarToken: true,
    },
  });
  if (!target) throw new NotFoundError("User");
  if (target.role === "SYSTEM_ADMIN") throw new ForbiddenError("You can't sign in as another admin");
  if (!target.active) throw new AppError(400, "Reactivate them first: deactivated accounts can't be signed in to");

  // The same details the app gets from /auth/me, worked out for them
  const access = await getAccess({ user: { userId: target.id, role: target.role, businessId: target.businessId } } as Request);
  const accessToken = signSignInAsToken({ userId: target.id, role: target.role, businessId: target.businessId, imp: adminId });
  const admin = await prisma.user.findUnique({ where: { id: adminId }, select: { firstName: true, lastName: true } });
  return {
    accessToken,
    expiresAt: new Date(Date.now() + SIGN_IN_AS_HOURS * 3_600_000).toISOString(),
    admin: admin ? `${admin.firstName} ${admin.lastName}` : "Admin",
    user: { ...target, editableStores: access.editableStores, calendarStores: access.calendarStores },
  };
}

// ---------- Announcements

export interface Audience {
  // These people, rather than everyone who matches
  userIds?: string[];
  businessId?: string;
  locationId?: string;
  roles?: ("OWNER" | "MANAGER" | "EMPLOYEE")[];
}

function audienceWhere(a: Audience): Prisma.UserWhereInput {
  if (a.userIds) return { active: true, role: { not: "SYSTEM_ADMIN" }, id: { in: a.userIds } };
  return {
    active: true,
    // No one at a paused business can read it
    OR: [{ businessId: null }, { business: { pausedAt: null } }],
    role: a.roles?.length ? { in: a.roles } : { not: "SYSTEM_ADMIN" },
    ...(a.businessId && { businessId: a.businessId }),
    ...(a.locationId && { locationId: a.locationId }),
  };
}

export async function audienceSize(a: Audience) {
  return { count: await prisma.user.count({ where: audienceWhere(a) }) };
}

// A message in everyone's notifications (and on their phone, if they've turned that on)
export async function announce(input: Audience & { title: string; body: string }) {
  const users = await prisma.user.findMany({ where: audienceWhere(input), select: { id: true } });
  if (!users.length) throw new AppError(400, "No one matches who you chose");
  // Marks each person's copy, so how many have read it can be counted
  const announcementId = randomUUID();
  const data = { type: "ANNOUNCEMENT", announcementId };
  await prisma.notification.createMany({ data: users.map((u) => ({ userId: u.id, title: input.title, body: input.body, data })) });
  sendPush(users.map((u) => ({ userId: u.id, title: input.title, body: input.body, data })));
  return { count: users.length, announcementId };
}

// How many people have read each announcement, by its id. Ones from before this was counted aren't here.
export async function announcementReads(): Promise<Record<string, number>> {
  const rows = await prisma.$queryRaw<{ id: string; read: number }[]>`
    SELECT "data"->>'announcementId' AS id, COUNT(*) FILTER (WHERE "read")::int AS read FROM "Notification"
    WHERE "data"->>'type' = 'ANNOUNCEMENT' AND "data"->>'announcementId' IS NOT NULL GROUP BY 1`;
  return Object.fromEntries(rows.map((r) => [r.id, r.read]));
}

// ---------- System

export async function system() {
  const started = Date.now();
  await prisma.$queryRaw`SELECT 1`;
  const dbMs = Date.now() - started;
  const now = new Date();
  const [businesses, stores, people, rotas, shifts, holidays, notifications, unread, activityEntries, sessions, expiredSessions, phones, templates, categories] =
    await Promise.all([
      prisma.business.count(),
      prisma.location.count(),
      prisma.user.count(),
      prisma.rota.count(),
      prisma.shift.count(),
      prisma.holidayRequest.count(),
      prisma.notification.count(),
      prisma.notification.count({ where: { read: false } }),
      prisma.auditLog.count(),
      prisma.session.count({ where: { expiresAt: { gt: now } } }),
      prisma.session.count({ where: { expiresAt: { lte: now } } }),
      prisma.pushToken.count(),
      prisma.shiftTemplate.count(),
      prisma.category.count(),
    ]);
  return {
    dbMs,
    serverTime: now.toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    node: process.version,
    environment: env.NODE_ENV,
    commit: process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT ?? null,
    commitMessage: process.env.RAILWAY_GIT_COMMIT_MESSAGE ?? null,
    memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
    pushConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
    swapApprovalRequired: env.SWAP_APPROVAL_REQUIRED,
    counts: { businesses, stores, people, rotas, shifts, holidays, notifications, unread, activityEntries, sessions, expiredSessions, phones, templates, categories },
  };
}

// Housekeeping: sign-ins that have run out, and read notifications older than 90 days
export async function cleanUp(what: "sessions" | "notifications") {
  if (what === "sessions") {
    const { count } = await prisma.session.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    return { removed: count };
  }
  const { count } = await prisma.notification.deleteMany({ where: { read: true, createdAt: { lt: new Date(Date.now() - 90 * DAY) } } });
  return { removed: count };
}
