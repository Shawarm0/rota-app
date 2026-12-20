import type { Request } from "express";
import prisma from "../lib/db.js";
import { ForbiddenError, NotFoundError } from "../lib/errors.js";
import { shiftMinutes } from "../lib/clock.js";

// Hourly pay rates (owners only) and labour cost (managers see totals)

export interface Rate {
  pencePerHour: number;
  effectiveFrom: Date;
}

// Each person's rates, newest first
export async function ratesFor(userIds: string[]) {
  const rows = userIds.length
    ? await prisma.payRate.findMany({ where: { userId: { in: userIds } }, orderBy: { effectiveFrom: "desc" } })
    : [];
  const byUser = new Map<string, Rate[]>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
  return byUser;
}

// The rate that applies on a date ("2026-12-20")
export function rateOn(rates: Rate[] | undefined, date: string) {
  const day = new Date(`${date}T00:00:00Z`).getTime();
  return rates?.find((r) => r.effectiveFrom.getTime() <= day)?.pencePerHour ?? null;
}

export const payFor = (minutes: number, pencePerHour: number) => Math.round((minutes / 60) * pencePerHour);

// Everyone in the owner's business with their rate history
export async function listRates(req: Request) {
  const businessId = req.user!.businessId;
  if (!businessId) return [];
  const people = await prisma.user.findMany({
    where: { businessId },
    select: { id: true, payRates: { orderBy: { effectiveFrom: "desc" }, select: { id: true, pencePerHour: true, effectiveFrom: true } } },
  });
  return people.map((p) => ({ userId: p.id, rates: p.payRates }));
}

async function assertInBusiness(req: Request, userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { businessId: true } });
  if (!user) throw new NotFoundError("User");
  if (user.businessId !== req.user!.businessId) throw new ForbiddenError("They're not in your business");
}

// Sets the rate from a date; the same date again replaces it
export async function setRate(req: Request, userId: string, pencePerHour: number, effectiveFrom: string) {
  await assertInBusiness(req, userId);
  const from = new Date(`${effectiveFrom}T00:00:00Z`);
  return prisma.payRate.upsert({
    where: { userId_effectiveFrom: { userId, effectiveFrom: from } },
    create: { userId, pencePerHour, effectiveFrom: from },
    update: { pencePerHour },
    select: { id: true, userId: true, pencePerHour: true, effectiveFrom: true },
  });
}

export async function deleteRate(req: Request, id: string) {
  const rate = await prisma.payRate.findUnique({ where: { id }, select: { userId: true } });
  if (!rate) throw new NotFoundError("Rate");
  await assertInBusiness(req, rate.userId);
  await prisma.payRate.delete({ where: { id } });
}

// Where a store is for clocking in, and how close staff must be; null clears it
export async function setClockArea(req: Request, locationId: string, area: { latitude: number; longitude: number; radiusMeters: number } | null) {
  const store = await prisma.location.findUnique({ where: { id: locationId }, select: { businessId: true } });
  if (!store) throw new NotFoundError("Store");
  if (store.businessId !== req.user!.businessId) throw new ForbiddenError("That store isn't in your business");
  return prisma.location.update({
    where: { id: locationId },
    data: area ? { latitude: area.latitude, longitude: area.longitude, clockRadiusMeters: area.radiusMeters } : { latitude: null, longitude: null, clockRadiusMeters: null },
    select: { id: true, name: true, latitude: true, longitude: true, clockRadiusMeters: true },
  });
}

export async function setBudget(req: Request, locationId: string, weeklyBudgetPence: number | null) {
  const store = await prisma.location.findUnique({ where: { id: locationId }, select: { businessId: true } });
  if (!store) throw new NotFoundError("Store");
  if (store.businessId !== req.user!.businessId) throw new ForbiddenError("That store isn't in your business");
  return prisma.location.update({ where: { id: locationId }, data: { weeklyBudgetPence }, select: { id: true, name: true, weeklyBudgetPence: true } });
}

// What a set of shifts (e.g. the draft being built) costs, per day and in total. Managers get totals,
// never a person's rate.
export async function estimate(req: Request, shifts: { userId?: string | null; date: string; startTime: string; endTime: string }[], storeId?: string | null) {
  const businessId = req.user!.businessId;
  const userIds = [...new Set(shifts.map((s) => s.userId).filter((v): v is string => !!v))];
  // Only people in this business count
  const known = businessId && userIds.length
    ? new Set((await prisma.user.findMany({ where: { id: { in: userIds }, businessId }, select: { id: true } })).map((u) => u.id))
    : new Set<string>();
  const rates = await ratesFor([...known]);
  const days: Record<string, { pence: number; minutes: number }> = {};
  const missing = new Set<string>();
  let totalPence = 0;
  let totalMinutes = 0;
  for (const s of shifts) {
    if (!s.userId || !known.has(s.userId)) continue;
    const minutes = shiftMinutes(s.startTime, s.endTime);
    const rate = rateOn(rates.get(s.userId), s.date);
    const day = (days[s.date] ??= { pence: 0, minutes: 0 });
    day.minutes += minutes;
    totalMinutes += minutes;
    if (rate === null) {
      missing.add(s.userId);
      continue;
    }
    const pence = payFor(minutes, rate);
    day.pence += pence;
    totalPence += pence;
  }
  const store = storeId && businessId
    ? await prisma.location.findFirst({ where: { id: storeId, businessId }, select: { weeklyBudgetPence: true } })
    : null;
  return { days, totalPence, totalMinutes, missingRates: missing.size, budgetPence: store?.weeklyBudgetPence ?? null };
}
