import type { Request } from "express";
import prisma from "../lib/db.js";
import { AppError, ForbiddenError, NotFoundError } from "../lib/errors.js";
import { getAccess } from "../middleware/authorize.js";
import { hasFeature } from "../lib/features.js";
import { shiftsAtStores, type Store } from "../lib/storeScope.js";
import { UNDO_CLOCK_OUT_MINUTES, addDays, londonParts, shiftMinutes, toMinutes, workedMinutes } from "../lib/clock.js";
import { payFor, rateOn, ratesFor, salariedOn, salaryFor, salaryTexts } from "./pay.service.js";
import { DEFAULT_CLOCK_RADIUS, distanceMetres, judgeClockIn } from "../lib/geo.js";
import { findStoreManagerIds } from "./recipients.service.js";
import { sendPush } from "./push.service.js";
import { renderPayrollPdf, renderPersonPdf } from "./payrollPdf.service.js";
import { term } from "../lib/terms.js";

// Clocking in and out, and the timesheets managers approve and send to payroll

const shiftSelect = {
  id: true,
  date: true,
  startTime: true,
  endTime: true,
  location: true,
  rota: { select: { locationId: true, location: { select: { id: true, name: true } } } },
} as const;

const entrySelect = {
  id: true,
  userId: true,
  shiftId: true,
  locationId: true,
  clockIn: true,
  clockInDistanceM: true,
  clockOut: true,
  clockOutUndone: true,
  breakMinutes: true,
  breakStartedAt: true,
  status: true,
  editedById: true,
  note: true,
  approvedAt: true,
  location: { select: { id: true, name: true, clockRadiusMeters: true } },
  shift: { select: shiftSelect },
} as const;

export interface Position {
  latitude: number;
  longitude: number;
  // How sure the phone is, in metres
  accuracy: number;
}

// A store's clock-in area, if it has one
export async function fenceOf(locationId: string | null) {
  if (!locationId) return null;
  const store = await prisma.location.findUnique({ where: { id: locationId }, select: { name: true, latitude: true, longitude: true, clockRadiusMeters: true } });
  if (!store || store.latitude === null || store.longitude === null) return null;
  return { name: store.name, latitude: store.latitude, longitude: store.longitude, radius: store.clockRadiusMeters ?? DEFAULT_CLOCK_RADIUS };
}

// Whether someone is close enough to the store to clock in. Only the distance is kept, never where they were.
function checkDistance(fence: NonNullable<Awaited<ReturnType<typeof fenceOf>>>, position: Position | null | undefined) {
  const verdict = judgeClockIn(fence, position);
  if (!verdict.ok) throw new AppError(verdict.status, verdict.message);
  return verdict.distance;
}

const todayDate = () => londonParts(new Date()).date;
const dayStart = (date: string) => new Date(`${date}T00:00:00Z`);

// Today's published shifts for someone (not ones still waiting for another store's approval)
function todaysShifts(userId: string) {
  return prisma.shift.findMany({
    where: { userId, date: dayStart(todayDate()), rota: { status: "PUBLISHED" }, crossStoreStatus: { not: "PENDING" } },
    orderBy: { startTime: "asc" },
    select: shiftSelect,
  });
}

// The store a shift is at: a visiting shift names its store, otherwise it's the rota's
export async function storeOfShift(shift: { location: string | null; rota: { locationId: string | null; location: { name: string } | null } }, businessId: string) {
  if (shift.location && shift.location !== shift.rota.location?.name) {
    const store = await prisma.location.findFirst({ where: { businessId, name: shift.location }, select: { id: true } });
    if (store) return store.id;
  }
  return shift.rota.locationId;
}

// ---------- Staff

export async function current(userId: string, businessId: string | null) {
  const [open, shifts, recent] = await Promise.all([
    prisma.timeEntry.findFirst({ where: { userId, status: "OPEN" }, select: entrySelect }),
    todaysShifts(userId),
    // Finished entries from about the last day; the app keeps today's
    prisma.timeEntry.findMany({
      where: { userId, status: { not: "OPEN" }, clockIn: { gte: new Date(Date.now() - 26 * 3_600_000) } },
      orderBy: { clockIn: "asc" },
      select: entrySelect,
    }),
  ]);
  // Which shifts need them at the store to clock in, so the app only asks for their location when it has to
  const fenced = await Promise.all(
    shifts.map(async (s) => {
      const fence = businessId ? await fenceOf(await storeOfShift(s, businessId)) : null;
      return { ...s, fence: fence ? { store: fence.name, radiusMeters: fence.radius } : null };
    }),
  );
  return { open, shifts: fenced, done: recent.filter((e) => londonParts(e.clockIn).date === todayDate()) };
}

// The site whose clock-in area contains this position (the nearest, if areas overlap)
async function siteAt(businessId: string, position: Position) {
  const sites = await prisma.location.findMany({
    where: { businessId, latitude: { not: null }, longitude: { not: null } },
    select: { id: true, latitude: true, longitude: true, clockRadiusMeters: true },
  });
  const inside = sites
    .map((s) => ({ id: s.id, d: distanceMetres(position, { latitude: s.latitude!, longitude: s.longitude! }), r: s.clockRadiusMeters ?? DEFAULT_CLOCK_RADIUS }))
    .filter((s) => s.d <= s.r + Math.min(position.accuracy ?? 0, 100))
    .sort((a, b) => a.d - b.d);
  return inside[0]?.id ?? null;
}

export async function clockIn(userId: string, businessId: string | null, shiftId?: string | null, position?: Position | null) {
  if (await prisma.timeEntry.findFirst({ where: { userId, status: "OPEN" }, select: { id: true } })) {
    throw new AppError(409, "You're already clocked in");
  }
  let shift: Awaited<ReturnType<typeof todaysShifts>>[number] | null = null;
  if (shiftId) {
    shift = await prisma.shift.findFirst({ where: { id: shiftId, userId }, select: shiftSelect });
    if (!shift) throw new NotFoundError("Shift");
    if (shift.date.toISOString().slice(0, 10) !== todayDate()) throw new AppError(400, "You can only clock in for today's shifts");
  } else {
    // The shift today that starts nearest to now
    const now = londonParts(new Date()).minutes;
    shift = (await todaysShifts(userId)).sort((a, b) => Math.abs(toMinutes(a.startTime) - now) - Math.abs(toMinutes(b.startTime) - now))[0] ?? null;
  }
  const home = await prisma.user.findUnique({ where: { id: userId }, select: { locationId: true } });
  let locationId = shift && businessId ? await storeOfShift(shift, businessId) : home?.locationId ?? null;
  // No shift and no home site (staff shared across sites): the site whose clock-in area they're in
  if (!locationId && !shift && businessId && position) locationId = await siteAt(businessId, position);
  // Stores with a location only let people clock in nearby
  const fence = await fenceOf(locationId);
  const clockInDistanceM = fence ? checkDistance(fence, position) : null;
  return prisma.timeEntry.create({ data: { userId, shiftId: shift?.id ?? null, locationId, clockIn: new Date(), clockInDistanceM }, select: entrySelect });
}

async function openEntry(userId: string) {
  const entry = await prisma.timeEntry.findFirst({ where: { userId, status: "OPEN" } });
  if (!entry) throw new AppError(400, "You're not clocked in");
  return entry;
}

const breakSoFar = (e: { breakStartedAt: Date | null }, now: Date) =>
  e.breakStartedAt ? Math.max(0, Math.round((now.getTime() - e.breakStartedAt.getTime()) / 60_000)) : 0;

export async function startBreak(userId: string) {
  const entry = await openEntry(userId);
  if (entry.breakStartedAt) throw new AppError(400, "You're already on a break");
  return prisma.timeEntry.update({ where: { id: entry.id }, data: { breakStartedAt: new Date() }, select: entrySelect });
}

export async function endBreak(userId: string) {
  const entry = await openEntry(userId);
  if (!entry.breakStartedAt) throw new AppError(400, "You're not on a break");
  return prisma.timeEntry.update({
    where: { id: entry.id },
    data: { breakMinutes: entry.breakMinutes + breakSoFar(entry, new Date()), breakStartedAt: null },
    select: entrySelect,
  });
}

export async function clockOut(userId: string) {
  const entry = await openEntry(userId);
  const now = new Date();
  return prisma.timeEntry.update({
    where: { id: entry.id },
    data: { clockOut: now, breakMinutes: entry.breakMinutes + breakSoFar(entry, now), breakStartedAt: null, status: "PENDING" },
    select: entrySelect,
  });
}

// Leaving before the end of the shift (feeling ill, an emergency): clock out with the reason on the
// hours, and tell the store's managers straight away so they can cover the rest of the shift.
export async function leaveEarly(userId: string, reason: string) {
  const open = await openEntry(userId);
  const entry = await clockOut(userId);
  await prisma.timeEntry.update({ where: { id: open.id }, data: { note: `Left early: ${reason}`.slice(0, 200) } });
  const person = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, businessId: true } });
  if (person?.businessId) {
    const managerIds = await findStoreManagerIds(person.businessId, open.locationId, userId);
    const left = entry.clockOut ? hhmm(new Date(entry.clockOut)) : "";
    const shift = entry.shift ? `${entry.shift.startTime}–${entry.shift.endTime} shift` : "shift";
    const notifications = managerIds.map((id) => ({
      userId: id,
      title: "Left early",
      body: `${person.firstName} ${person.lastName} left their ${shift}${entry.location ? ` at ${entry.location.name}` : ""} at ${left}: ${reason}`,
      data: { type: "LEFT_EARLY", timeEntryId: open.id, shiftId: open.shiftId },
    }));
    if (notifications.length) {
      await prisma.notification.createMany({ data: notifications });
      sendPush(notifications);
    }
  }
  return { ...entry, note: `Left early: ${reason}`.slice(0, 200) };
}

// Clocked out by mistake: carry on as if they never had, for a short while afterwards. Not once a manager
// has changed or approved the hours, and at a store with a location only from there.
export async function undoClockOut(userId: string, position?: Position | null) {
  if (await prisma.timeEntry.findFirst({ where: { userId, status: "OPEN" }, select: { id: true } })) {
    throw new AppError(409, "You're already clocked in");
  }
  const last = await prisma.timeEntry.findFirst({
    where: { userId, clockOut: { not: null } },
    orderBy: { clockOut: "desc" },
    select: { id: true, status: true, editedById: true, clockOut: true, locationId: true },
  });
  // Say why it can't be undone: a manager has already dealt with the hours, or it's too late
  if (last?.status === "APPROVED") {
    throw new AppError(400, "Your manager has already approved those hours. Clock in again, and ask them to fix the gap.");
  }
  if (last?.editedById) {
    throw new AppError(400, "Your manager has already changed those hours. Clock in again, and ask them to fix the gap.");
  }
  const tooLate = !last?.clockOut || Date.now() - last.clockOut.getTime() > UNDO_CLOCK_OUT_MINUTES * 60_000;
  if (!last || last.status !== "PENDING" || tooLate) {
    throw new AppError(400, `You can only undo a clock-out in the ${UNDO_CLOCK_OUT_MINUTES} minutes after it. Clock in again, and ask your manager to fix the gap.`);
  }
  const fence = await fenceOf(last.locationId);
  if (fence) checkDistance(fence, position);
  return prisma.timeEntry.update({ where: { id: last.id }, data: { clockOut: null, status: "OPEN", clockOutUndone: true }, select: entrySelect });
}

export async function mine(userId: string, from: string, to: string) {
  return prisma.timeEntry.findMany({
    where: { userId, clockIn: { gte: new Date(dayStart(from).getTime() - 3_600_000), lt: dayStart(addDays(to, 1)) } },
    orderBy: { clockIn: "desc" },
    select: entrySelect,
  });
}

// ---------- Managers

// Stores whose hours this person looks after
async function allowedStores(req: Request): Promise<Store[]> {
  const businessId = req.user!.businessId;
  if (!businessId) return [];
  const access = await getAccess(req);
  if (access.editableStores === null) return prisma.location.findMany({ where: { businessId }, select: { id: true, name: true } });
  return access.editableStores;
}

async function assertEntriesAccess(req: Request, entries: { userId: string; locationId: string | null }[]) {
  const stores = await allowedStores(req);
  const people = await prisma.user.findMany({
    where: { id: { in: [...new Set(entries.map((e) => e.userId))] } },
    select: { id: true, businessId: true, locationId: true },
  });
  for (const e of entries) {
    const person = people.find((p) => p.id === e.userId);
    if (!person || person.businessId !== req.user!.businessId) throw new ForbiddenError("They're not in your business");
    const storeId = e.locationId ?? person.locationId;
    if (!stores.some((s) => s.id === storeId)) throw new ForbiddenError(`Those hours are at ${term.aStore} you don't manage`);
  }
}

function checkTimes(clockIn: Date, clockOut: Date | null, breakMinutes: number) {
  if (clockIn.getTime() > Date.now() + 5 * 60_000) throw new AppError(400, "Clock-in can't be in the future");
  if (!clockOut) return;
  const minutes = (clockOut.getTime() - clockIn.getTime()) / 60_000;
  if (minutes <= 0) throw new AppError(400, "Clock-out must be after clock-in");
  if (minutes > 24 * 60) throw new AppError(400, "That's more than 24 hours");
  if (breakMinutes >= minutes) throw new AppError(400, "The break is longer than the time worked");
}

// The week (or any range) for the stores this person manages: every clocked entry and every rota'd shift,
// so missing clock-ins show too. Without clocking in on their plan, the rota's shifts are the hours and
// anything clocked before is left out. Owners also get pay.
export async function timesheet(req: Request, from: string, to: string, storeIds?: string[]) {
  const businessId = req.user!.businessId;
  const clocks = hasFeature(req, "CLOCKING");
  const stores = (await allowedStores(req)).filter((s) => !storeIds?.length || storeIds.includes(s.id));
  if (!businessId || !stores.length) return { stores, clocks, showPay: false, entries: [], shifts: [], salaries: [] };
  const ids = stores.map((s) => s.id);
  const [entries, shifts] = await Promise.all([
    !clocks ? [] : prisma.timeEntry.findMany({
      where: {
        user: { businessId },
        // An hour either side of the range covers the gap between UTC and UK time
        clockIn: { gte: new Date(dayStart(from).getTime() - 3_600_000), lt: new Date(dayStart(addDays(to, 1)).getTime() + 3_600_000) },
        OR: [
          { locationId: { in: ids } },
          { locationId: null, user: { locationId: { in: ids } } },
          // Looking at every store: hours with no store at all (e.g. shared staff clocking in off-rota), so a manager can set one
          ...(storeIds?.length ? [] : [{ locationId: null, user: { locationId: null } }]),
        ],
      },
      orderBy: { clockIn: "asc" },
      select: { ...entrySelect, user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    }),
    prisma.shift.findMany({
      where: {
        date: { gte: dayStart(from), lte: dayStart(to) },
        userId: { not: null },
        crossStoreStatus: { not: "PENDING" },
        rota: { businessId, status: "PUBLISHED" },
        AND: [shiftsAtStores(stores)],
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      select: { ...shiftSelect, userId: true, user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    }),
  ]);
  const inRange = entries.filter((e) => {
    const d = londonParts(e.clockIn).date;
    return d >= from && d <= to;
  });
  const showPay = req.user!.role === "OWNER";
  // Salaried people are paid for the period whether or not they worked: everyone based at these stores,
  // plus anyone salaried who worked or was on the rota here
  const salariedPeople = showPay
    ? await prisma.user.findMany({
        where: {
          businessId,
          payRates: { some: { salaryPence: { not: null } } },
          // Someone deactivated (left) only if they worked here in the period
          OR: [
            { active: true, locationId: { in: ids } },
            // Every store: salaried people based nowhere in particular (staff shared across sites)
            ...(storeIds?.length ? [] : [{ active: true, locationId: null }]),
            { id: { in: [...new Set([...inRange.map((e) => e.userId), ...shifts.map((s) => s.userId!)])] } },
          ],
        },
        select: { id: true, firstName: true, lastName: true, email: true, location: { select: { name: true } } },
      })
    : [];
  const rates = showPay
    ? await ratesFor([...new Set([...inRange.map((e) => e.userId), ...shifts.map((s) => s.userId!), ...salariedPeople.map((u) => u.id)])])
    : null;
  const salaries = salariedPeople
    .map((u) => ({
      user: { id: u.id, firstName: u.firstName, lastName: u.lastName, email: u.email },
      pence: salaryFor(rates?.get(u.id), from, to),
      salary: salaryTexts(rates?.get(u.id), from, to).join(", then "),
      store: u.location?.name ?? null,
    }))
    // Nothing owed for the period (e.g. salaried only from later on), or left and not working here
    .filter((s) => s.pence > 0);
  return {
    stores,
    clocks,
    showPay,
    entries: inRange.map((e) => {
      const date = londonParts(e.clockIn).date;
      return {
        ...e,
        workedMinutes: workedMinutes(e),
        pencePerHour: rates ? rateOn(rates.get(e.userId), date) : null,
        // Paid by salary that day, so these hours cost nothing extra
        salaried: rates ? salariedOn(rates.get(e.userId), date) : false,
      };
    }),
    shifts: shifts.map((s) => {
      const date = s.date.toISOString().slice(0, 10);
      return {
        ...s,
        minutes: shiftMinutes(s.startTime, s.endTime),
        pencePerHour: rates ? rateOn(rates.get(s.userId!), date) : null,
        salaried: rates ? salariedOn(rates.get(s.userId!), date) : false,
      };
    }),
    // Owners only: salary owed for the period, per salaried person
    salaries,
  };
}

export async function approve(req: Request, ids: string[]) {
  const entries = await prisma.timeEntry.findMany({ where: { id: { in: ids } }, select: { id: true, userId: true, locationId: true, status: true } });
  await assertEntriesAccess(req, entries);
  const ready = entries.filter((e) => e.status === "PENDING").map((e) => e.id);
  if (ready.length) {
    await prisma.timeEntry.updateMany({ where: { id: { in: ready } }, data: { status: "APPROVED", approvedById: req.user!.userId, approvedAt: new Date() } });
  }
  return { approved: ready.length, skipped: entries.length - ready.length };
}

// A manager fixing times; it goes back to waiting for approval
export async function updateEntry(req: Request, id: string, input: { clockIn: string; clockOut?: string | null; breakMinutes: number; note?: string | null }) {
  const entry = await prisma.timeEntry.findUnique({ where: { id }, select: { userId: true, locationId: true, status: true } });
  if (!entry) throw new NotFoundError("Hours");
  await assertEntriesAccess(req, [entry]);
  const clockIn = new Date(input.clockIn);
  const clockOut = input.clockOut ? new Date(input.clockOut) : null;
  if (!clockOut && entry.status !== "OPEN") throw new AppError(400, "Add a clock-out time");
  checkTimes(clockIn, clockOut, input.breakMinutes);
  return prisma.timeEntry.update({
    where: { id },
    data: {
      clockIn,
      clockOut,
      breakMinutes: input.breakMinutes,
      note: input.note || null,
      ...(clockOut && { breakStartedAt: null }),
      status: clockOut ? "PENDING" : "OPEN",
      editedById: req.user!.userId,
      approvedById: null,
      approvedAt: null,
    },
    select: entrySelect,
  });
}

// Hours a manager adds for someone who forgot to clock in
export async function createEntry(
  req: Request,
  input: { userId: string; locationId: string; shiftId?: string | null; clockIn: string; clockOut?: string | null; breakMinutes: number; note?: string | null },
) {
  const stores = await allowedStores(req);
  if (!stores.some((s) => s.id === input.locationId)) throw new ForbiddenError(`That's ${term.aStore} you don't manage`);
  const person = await prisma.user.findUnique({ where: { id: input.userId }, select: { businessId: true } });
  if (!person || person.businessId !== req.user!.businessId) throw new ForbiddenError("They're not in your business");
  if (!input.clockOut) throw new AppError(400, "Add a clock-out time");
  const clockIn = new Date(input.clockIn);
  const clockOut = new Date(input.clockOut);
  checkTimes(clockIn, clockOut, input.breakMinutes);
  if (input.shiftId && !(await prisma.shift.findFirst({ where: { id: input.shiftId, userId: input.userId }, select: { id: true } }))) {
    throw new AppError(400, "That shift isn't theirs");
  }
  return prisma.timeEntry.create({
    data: {
      userId: input.userId,
      locationId: input.locationId,
      shiftId: input.shiftId || null,
      clockIn,
      clockOut,
      breakMinutes: input.breakMinutes,
      note: input.note || null,
      status: "PENDING",
      editedById: req.user!.userId,
    },
    select: entrySelect,
  });
}

export async function removeEntry(req: Request, id: string) {
  const entry = await prisma.timeEntry.findUnique({ where: { id }, select: { userId: true, locationId: true } });
  if (!entry) throw new NotFoundError("Hours");
  await assertEntriesAccess(req, [entry]);
  await prisma.timeEntry.delete({ where: { id } });
}

// ---------- Payroll export

const csvCell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote anything with a comma, quote or line break; stop spreadsheets treating it as a formula
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (rows: (string | number | null | undefined)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
const hhmm = (d: Date | null) => {
  if (!d) return "";
  const m = londonParts(d).minutes;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const hours = (minutes: number) => (minutes / 60).toFixed(2);
const pounds = (pence: number) => (pence / 100).toFixed(2);

// Hours for payroll: each shift worked (approved hours, or the rota's without clocking in) and a total per person. Owners get pay; store managers hours.
// With a person, only their hours.
async function payrollData(req: Request, from: string, to: string, storeIds: string[] | undefined, personId?: string) {
  const sheet = await timesheet(req, from, to, storeIds);
  const theirs = <T extends { userId: string | null }>(list: T[]) => (personId ? list.filter((x) => x.userId === personId) : list);
  const entries = theirs(sheet.entries);
  const approved = entries.filter((e) => e.status === "APPROVED");
  const rows = sheet.clocks
    ? approved.map((e) => ({
        date: londonParts(e.clockIn).date,
        user: e.user,
        store: e.location?.name ?? "",
        rota: e.shift ? { start: e.shift.startTime, end: e.shift.endTime } : null,
        clockIn: hhmm(e.clockIn),
        clockOut: hhmm(e.clockOut),
        breakMinutes: e.breakMinutes,
        minutes: e.workedMinutes,
        pencePerHour: e.pencePerHour,
        salaried: e.salaried,
        note: e.note,
        changed: !!e.editedById || e.clockOutUndone,
      }))
    : theirs(sheet.shifts).map((s) => ({
        date: s.date.toISOString().slice(0, 10),
        user: s.user!,
        store: s.location ?? s.rota.location?.name ?? "",
        rota: { start: s.startTime, end: s.endTime },
        clockIn: "",
        clockOut: "",
        breakMinutes: 0,
        minutes: s.minutes,
        pencePerHour: s.pencePerHour,
        salaried: s.salaried,
        note: null,
        changed: false,
      }));
  type Person = {
    name: string;
    email: string;
    stores: Set<string>;
    shifts: number;
    minutes: number;
    // Hourly pay plus salary
    pence: number;
    rates: Set<number>;
    noRate: boolean;
    // Salary owed for the period, and what it is ("£2,000 a month")
    salaryPence: number;
    salary: string | null;
  };
  const people = new Map<string, Person>();
  const personFor = (u: { id: string; firstName: string; lastName: string; email: string }) => {
    const p = people.get(u.id) ?? {
      name: `${u.firstName} ${u.lastName}`,
      email: u.email,
      stores: new Set<string>(),
      shifts: 0,
      minutes: 0,
      pence: 0,
      rates: new Set<number>(),
      noRate: false,
      salaryPence: 0,
      salary: null,
    };
    people.set(u.id, p);
    return p;
  };
  for (const e of rows) {
    const p = personFor(e.user);
    if (e.store) p.stores.add(e.store);
    p.shifts += 1;
    p.minutes += e.minutes;
    // Salaried that day: the hours are covered by the salary
    if (e.salaried) continue;
    if (e.pencePerHour === null) p.noRate = true;
    else {
      p.rates.add(e.pencePerHour);
      p.pence += payFor(e.minutes, e.pencePerHour);
    }
  }
  // Salaries are paid whatever the hours, so salaried people are in even with none approved
  for (const s of sheet.salaries) {
    if (personId && s.user.id !== personId) continue;
    const p = personFor(s.user);
    // No hours here: show the store they're based at
    if (!p.stores.size && s.store) p.stores.add(s.store);
    p.salaryPence = s.pence;
    p.salary = s.salary;
    p.pence += s.pence;
  }
  const allStores = !storeIds?.length;
  return {
    showPay: sheet.showPay,
    clocks: sheet.clocks,
    rows,
    waiting: entries.length - approved.length,
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    storesLabel: allStores ? `All ${term.stores}` : sheet.stores.map((s) => s.name).join(", "),
    fileStores: sheet.stores.length === 1 && !allStores ? sheet.stores[0].name.toLowerCase().replace(/[^a-z0-9]+/g, "-") : "all-stores",
  };
}

// The person a one-person export is for: someone in this business
async function exportPerson(req: Request, personId: string | undefined) {
  if (!personId) return null;
  const person = await prisma.user.findUnique({ where: { id: personId }, select: { id: true, firstName: true, lastName: true, businessId: true } });
  if (!person || person.businessId !== req.user!.businessId) throw new NotFoundError("Person");
  return { ...person, name: `${person.firstName} ${person.lastName}`, slug: `${person.firstName}-${person.lastName}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") };
}

export async function exportCsv(req: Request, from: string, to: string, storeIds: string[] | undefined, format: "summary" | "detail", personId?: string) {
  const person = await exportPerson(req, personId);
  const data = await payrollData(req, from, to, storeIds, person?.id);
  const pay = data.showPay;
  let rows: (string | number | null)[][];
  if (format === "detail") {
    const clocks = data.clocks;
    rows = [
      ["Date", "Employee", "Email", term.Store, "Rota start", "Rota end", ...(clocks ? ["Clock in", "Clock out", "Break (min)"] : []), "Paid hours", ...(pay ? ["Hourly rate (GBP)", "Pay (GBP)"] : []), ...(clocks || pay ? ["Note"] : [])],
      ...data.rows.map((e) => [
        e.date,
        `${e.user.firstName} ${e.user.lastName}`,
        e.user.email,
        e.store,
        e.rota?.start ?? "",
        e.rota?.end ?? "",
        ...(clocks ? [e.clockIn, e.clockOut, e.breakMinutes] : []),
        hours(e.minutes),
        ...(pay
          ? e.salaried
            ? ["Salaried", ""]
            : [e.pencePerHour === null ? "" : pounds(e.pencePerHour), e.pencePerHour === null ? "" : pounds(payFor(e.minutes, e.pencePerHour))]
          : []),
        ...(clocks || pay ? [e.note ?? ""] : []),
      ]),
      // A line per salary, so the pay column adds up to the total
      ...(pay
        ? data.people
            .filter((p) => p.salaryPence)
            .map((p) => [`${from} to ${to}`, p.name, p.email, [...p.stores].join("; "), "", "", ...(clocks ? ["", "", ""] : []), "", "", pounds(p.salaryPence), `Salary: ${p.salary}`])
        : []),
    ];
  } else {
    rows = [
      ["Employee", "Email", term.Stores, "Shifts", "Paid hours", ...(pay ? ["Gross pay (GBP)", "Note"] : [])],
      ...data.people.map((p) => [
        p.name,
        p.email,
        [...p.stores].join("; "),
        p.shifts,
        hours(p.minutes),
        ...(pay ? [pounds(p.pence), [p.salary && `Salary: ${p.salary}`, p.noRate && "Some hours have no pay rate"].filter(Boolean).join(". ")] : []),
      ]),
    ];
  }
  return { csv: toCsv(rows), waiting: data.waiting, filename: `payroll-${person ? person.slug : data.fileStores}-${from}-to-${to}-${format}.csv` };
}

// The same hours as a printable PDF, laid out like the hours report
export async function exportPdf(req: Request, from: string, to: string, storeIds: string[] | undefined, format: "summary" | "detail", personId?: string) {
  const person = await exportPerson(req, personId);
  const data = await payrollData(req, from, to, storeIds, person?.id);
  const [business, me] = await Promise.all([
    req.user!.businessId ? prisma.business.findUnique({ where: { id: req.user!.businessId }, select: { name: true } }) : null,
    prisma.user.findUnique({ where: { id: req.user!.userId }, select: { firstName: true, lastName: true } }),
  ]);
  const shiftRows = data.rows.map((e) => ({
    date: e.date,
    name: `${e.user.firstName} ${e.user.lastName}`,
    store: e.store,
    rota: e.rota ? `${e.rota.start}–${e.rota.end}` : "",
    clocked: `${e.clockIn}–${e.clockOut}`,
    breakMinutes: e.breakMinutes,
    minutes: e.minutes,
    rate: data.showPay ? e.pencePerHour : null,
    salaried: data.showPay && e.salaried,
    pence: data.showPay && !e.salaried && e.pencePerHour !== null ? payFor(e.minutes, e.pencePerHour) : null,
    changed: e.changed,
  }));
  // One person: their hours and pay together, every shift listed
  if (person) {
    const summary = data.people[0];
    const pdf = await renderPersonPdf({
      businessName: business?.name ?? "Rota",
      storesLabel: summary?.stores.size ? [...summary.stores].join(", ") : data.storesLabel,
      generatedBy: me ? `${me.firstName} ${me.lastName}` : "Rota",
      from,
      to,
      showPay: data.showPay,
      clocks: data.clocks,
      waiting: data.waiting,
      name: person.name,
      rates: summary ? [...summary.rates] : [],
      noRate: summary?.noRate ?? false,
      salary: summary?.salary ?? null,
      salaryPence: summary?.salaryPence ?? 0,
      shifts: shiftRows,
    });
    return { pdf, waiting: data.waiting, filename: `hours-${person.slug}-${from}-to-${to}.pdf` };
  }
  const pdf = await renderPayrollPdf({
    businessName: business?.name ?? "Rota",
    storesLabel: data.storesLabel,
    generatedBy: me ? `${me.firstName} ${me.lastName}` : "Rota",
    from,
    to,
    showPay: data.showPay,
    clocks: data.clocks,
    waiting: data.waiting,
    people: data.people.map((p) => ({ name: p.name, stores: [...p.stores], shifts: p.shifts, minutes: p.minutes, pence: p.pence, rates: [...p.rates], noRate: p.noRate, salary: p.salary })),
    shifts: format === "detail" ? shiftRows : null,
  });
  return { pdf, waiting: data.waiting, filename: `payroll-${data.fileStores}-${from}-to-${to}.pdf` };
}
