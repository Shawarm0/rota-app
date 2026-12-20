import type { Request } from "express";
import prisma from "../lib/db.js";
import { ForbiddenError, NotFoundError } from "../lib/errors.js";
import { addDays, shiftMinutes } from "../lib/clock.js";
import { term } from "../lib/terms.js";

// Pay (owners only): an hourly rate, or a salary paid the same whatever hours are worked.
// Labour cost (managers see totals).

export type SalaryPeriod = "WEEK" | "MONTH" | "YEAR";

export interface Rate {
  pencePerHour: number | null;
  salaryPence: number | null;
  salaryPeriod: SalaryPeriod | null;
  effectiveFrom: Date;
}

const rateSelect = { id: true, pencePerHour: true, salaryPence: true, salaryPeriod: true, effectiveFrom: true } as const;

// Each person's rates, newest first
export async function ratesFor(userIds: string[]) {
  const rows = userIds.length
    ? await prisma.payRate.findMany({ where: { userId: { in: userIds } }, orderBy: { effectiveFrom: "desc" } })
    : [];
  const byUser = new Map<string, Rate[]>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
  return byUser;
}

// The pay that applies on a date ("2026-12-20")
export function payOn(rates: Rate[] | undefined, date: string) {
  const day = new Date(`${date}T00:00:00Z`).getTime();
  return rates?.find((r) => r.effectiveFrom.getTime() <= day) ?? null;
}

// The hourly rate on a date; null if they have none, or are salaried then
export const rateOn = (rates: Rate[] | undefined, date: string) => payOn(rates, date)?.pencePerHour ?? null;

export const salariedOn = (rates: Rate[] | undefined, date: string) => payOn(rates, date)?.salaryPence != null;

const daysInMonth = (date: string) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();

// One day's share of a salary: a week's over 7 days, a month's over that month's days, a year's as 12 months.
// So a whole week or calendar month comes to exactly the salary.
function salaryDay(rate: Rate, date: string) {
  if (rate.salaryPence == null || !rate.salaryPeriod) return 0;
  if (rate.salaryPeriod === "WEEK") return rate.salaryPence / 7;
  if (rate.salaryPeriod === "MONTH") return rate.salaryPence / daysInMonth(date);
  return rate.salaryPence / 12 / daysInMonth(date);
}

// Salary owed for the days from–to (inclusive), only the days they were salaried
export function salaryFor(rates: Rate[] | undefined, from: string, to: string) {
  if (!rates?.some((r) => r.salaryPence != null)) return 0;
  let total = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const rate = payOn(rates, d);
    if (rate) total += salaryDay(rate, d);
  }
  return Math.round(total);
}

const PERIOD_WORD: Record<SalaryPeriod, string> = { WEEK: "a week", MONTH: "a month", YEAR: "a year" };
export const poundsText = (pence: number) =>
  `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
// "£2,000 a month"
export const salaryText = (rate: Pick<Rate, "salaryPence" | "salaryPeriod">) =>
  rate.salaryPence != null && rate.salaryPeriod ? `${poundsText(rate.salaryPence)} ${PERIOD_WORD[rate.salaryPeriod]}` : null;

// The salaries in effect over from–to, e.g. "£2,000 a month"
export function salaryTexts(rates: Rate[] | undefined, from: string, to: string) {
  const texts = new Set<string>();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const text = salaryText(payOn(rates, d) ?? { salaryPence: null, salaryPeriod: null });
    if (text) texts.add(text);
  }
  return [...texts];
}

// Monday of the week a date is in
export function mondayOf(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

export const payFor = (minutes: number, pencePerHour: number) => Math.round((minutes / 60) * pencePerHour);

// Everyone in the owner's business with their rate history
export async function listRates(req: Request) {
  const businessId = req.user!.businessId;
  if (!businessId) return [];
  const people = await prisma.user.findMany({
    where: { businessId },
    select: { id: true, payRates: { orderBy: { effectiveFrom: "desc" }, select: rateSelect } },
  });
  return people.map((p) => ({ userId: p.id, rates: p.payRates }));
}

async function assertInBusiness(req: Request, userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { businessId: true } });
  if (!user) throw new NotFoundError("User");
  if (user.businessId !== req.user!.businessId) throw new ForbiddenError("They're not in your business");
}

// Sets their pay from a date, hourly or salaried; the same date again replaces it
export async function setRate(
  req: Request,
  userId: string,
  input: { effectiveFrom: string } & ({ pencePerHour: number } | { salaryPence: number; salaryPeriod: SalaryPeriod }),
) {
  await assertInBusiness(req, userId);
  const from = new Date(`${input.effectiveFrom}T00:00:00Z`);
  const pay =
    "pencePerHour" in input
      ? { pencePerHour: input.pencePerHour, salaryPence: null, salaryPeriod: null }
      : { pencePerHour: null, salaryPence: input.salaryPence, salaryPeriod: input.salaryPeriod };
  return prisma.payRate.upsert({
    where: { userId_effectiveFrom: { userId, effectiveFrom: from } },
    create: { userId, ...pay, effectiveFrom: from },
    update: pay,
    select: { ...rateSelect, userId: true },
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
  if (!store) throw new NotFoundError(term.Store);
  if (store.businessId !== req.user!.businessId) throw new ForbiddenError(`That ${term.store} isn't in your business`);
  return prisma.location.update({
    where: { id: locationId },
    data: area ? { latitude: area.latitude, longitude: area.longitude, clockRadiusMeters: area.radiusMeters } : { latitude: null, longitude: null, clockRadiusMeters: null },
    select: { id: true, name: true, latitude: true, longitude: true, clockRadiusMeters: true },
  });
}

export async function setBudget(req: Request, locationId: string, weeklyBudgetPence: number | null) {
  const store = await prisma.location.findUnique({ where: { id: locationId }, select: { businessId: true } });
  if (!store) throw new NotFoundError(term.Store);
  if (store.businessId !== req.user!.businessId) throw new ForbiddenError(`That ${term.store} isn't in your business`);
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
  // Salaried people cost their salary for each week they're on, whatever the hours: shared across the
  // days they work that week in proportion to the hours. Keyed "userId|monday" → date → minutes.
  const salaried = new Map<string, Map<string, number>>();
  for (const s of shifts) {
    if (!s.userId || !known.has(s.userId)) continue;
    const minutes = shiftMinutes(s.startTime, s.endTime);
    const rate = rateOn(rates.get(s.userId), s.date);
    const day = (days[s.date] ??= { pence: 0, minutes: 0 });
    day.minutes += minutes;
    totalMinutes += minutes;
    if (salariedOn(rates.get(s.userId), s.date)) {
      const key = `${s.userId}|${mondayOf(s.date)}`;
      const week = salaried.get(key) ?? new Map<string, number>();
      week.set(s.date, (week.get(s.date) ?? 0) + Math.max(minutes, 1));
      salaried.set(key, week);
      continue;
    }
    if (rate === null) {
      missing.add(s.userId);
      continue;
    }
    const pence = payFor(minutes, rate);
    day.pence += pence;
    totalPence += pence;
  }
  for (const [key, week] of salaried) {
    const [userId, monday] = key.split("|");
    const pay = salaryFor(rates.get(userId), monday, addDays(monday, 6));
    const weekMinutes = [...week.values()].reduce((a, b) => a + b, 0);
    let left = pay;
    const dates = [...week.keys()].sort();
    dates.forEach((date, i) => {
      // The last day takes what rounding left, so the week adds up to the salary exactly
      const share = i === dates.length - 1 ? left : Math.round((pay * week.get(date)!) / weekMinutes);
      left -= share;
      days[date].pence += share;
    });
    totalPence += pay;
  }
  const store = storeId && businessId
    ? await prisma.location.findFirst({ where: { id: storeId, businessId }, select: { weeklyBudgetPence: true } })
    : null;
  return { days, totalPence, totalMinutes, missingRates: missing.size, budgetPence: store?.weeklyBudgetPence ?? null };
}
