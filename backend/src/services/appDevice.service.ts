import crypto from "crypto";
import prisma from "../lib/db.js";
import { CLOSED, CLOSED_TEXT, closedBecause } from "../lib/billing.js";
import { UnauthorizedError } from "../lib/errors.js";
import { addDays, londonParts, shiftMinutes, toMinutes } from "../lib/clock.js";
import { getUnreadCount } from "./notification.service.js";
import { fenceOf, storeOfShift } from "./time.service.js";
import type { ApnsEnv } from "../lib/apns.js";

// Phones running the Rota iOS app. Signing in on the web app inside it gives the phone its own key, so
// the app's widget and clock-in reminders can read the person's coming shifts without the web app's
// sign-in (whose refresh tokens only work once). Signing out anywhere that signs out everywhere drops it.

const hashOf = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

// Reinstalls and old phones that never signed out: only the most recent few are kept
const MAX_DEVICES = 10;

export async function register(userId: string, name?: string) {
  const key = crypto.randomBytes(32).toString("base64url");
  const device = await prisma.appDevice.create({ data: { userId, keyHash: hashOf(key), name: name || null }, select: { id: true } });
  const extra = await prisma.appDevice.findMany({ where: { userId }, orderBy: { lastSeenAt: "desc" }, skip: MAX_DEVICES, select: { id: true } });
  if (extra.length) await prisma.appDevice.deleteMany({ where: { id: { in: extra.map((d) => d.id) } } });
  return { deviceId: device.id, deviceKey: key };
}

export type Device = Awaited<ReturnType<typeof authenticate>>;

// Whether clocking in is on their business's plan
export const canClock = (device: Device) => !!device.user.business?.features.includes("TIMESHEETS");

// The phone a key belongs to, if it's still signed in
export async function authenticate(key: string) {
  const device = await prisma.appDevice.findUnique({
    where: { keyHash: hashOf(key) },
    select: {
      id: true,
      createdAt: true,
      lastSeenAt: true,
      user: { select: { id: true, firstName: true, businessId: true, active: true, signedOutAt: true, business: { select: { ...CLOSED, features: true } } } },
    },
  });
  if (!device || !device.user.active) throw new UnauthorizedError("This phone is signed out. Open Rota to sign in.");
  const closed = closedBecause(device.user.business);
  if (closed) throw new UnauthorizedError(CLOSED_TEXT[closed]);
  // Signed out of every device since this phone signed in
  if (device.user.signedOutAt && device.createdAt <= device.user.signedOutAt) {
    await prisma.appDevice.delete({ where: { id: device.id } }).catch(() => {});
    throw new UnauthorizedError("This phone is signed out. Open Rota to sign in.");
  }
  // Noted at most hourly, so the widget's frequent checks don't each write to the database
  if (Date.now() - device.lastSeenAt.getTime() > 60 * 60_000) {
    void prisma.appDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  return device;
}

// Notifications allowed in the app. A token belongs to one phone, so any older row holding it lets go.
export async function setPushToken(deviceId: string, token: string, environment: ApnsEnv) {
  await prisma.$transaction([
    prisma.appDevice.updateMany({ where: { apnsToken: token, id: { not: deviceId } }, data: { apnsToken: null, apnsEnv: null } }),
    prisma.appDevice.update({ where: { id: deviceId }, data: { apnsToken: token, apnsEnv: environment } }),
  ]);
}

export async function clearPushToken(deviceId: string) {
  await prisma.appDevice.update({ where: { id: deviceId }, data: { apnsToken: null, apnsEnv: null } });
}

export async function signOut(deviceId: string) {
  await prisma.appDevice.deleteMany({ where: { id: deviceId } });
}

// A UK wall-clock time on a date ("2026-03-29", 09:00) as an instant, through GMT and BST alike
export function londonInstant(date: string, minutes: number) {
  const asIfUtc = new Date(`${date}T00:00:00Z`).getTime() + minutes * 60_000;
  // How far London is ahead of UTC at a moment
  const offset = (t: number) => {
    const p = londonParts(new Date(t));
    return new Date(`${p.date}T00:00:00Z`).getTime() + p.minutes * 60_000 - t;
  };
  // Twice, so a time near the clocks changing settles on the right side of it
  const first = asIfUtc - offset(asIfUtc);
  return new Date(asIfUtc - offset(first));
}

// What the app's widget and reminders need: coming shifts with their store and its clock-in area, and
// whether they're clocked in now. Published shifts only, as staff see them.
export async function summary(device: Device) {
  const { user } = device;
  // Without clocking in on their plan, there's nothing to be reminded of
  const clocks = canClock(device);
  const today = londonParts(new Date()).date;
  const [shifts, open, unread] = await Promise.all([
    prisma.shift.findMany({
      where: {
        userId: user.id,
        crossStoreStatus: { not: "PENDING" },
        rota: { status: "PUBLISHED" },
        // From yesterday, for a night shift still running, to two weeks ahead
        date: { gte: new Date(`${addDays(today, -1)}T00:00:00Z`), lte: new Date(`${addDays(today, 14)}T00:00:00Z`) },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 40,
      select: {
        id: true,
        date: true,
        startTime: true,
        endTime: true,
        location: true,
        notes: true,
        rota: { select: { locationId: true, location: { select: { name: true } } } },
      },
    }),
    prisma.timeEntry.findFirst({
      where: { userId: user.id, status: "OPEN" },
      select: { clockIn: true, breakStartedAt: true, breakMinutes: true, shiftId: true, location: { select: { name: true } } },
    }),
    getUnreadCount(user.id),
  ]);

  const now = Date.now();
  const coming = shifts
    .map((s) => {
      const date = s.date.toISOString().slice(0, 10);
      const startsAt = londonInstant(date, toMinutes(s.startTime));
      return { ...s, date, startsAt, endsAt: new Date(startsAt.getTime() + shiftMinutes(s.startTime, s.endTime) * 60_000) };
    })
    .filter((s) => s.endsAt.getTime() > now)
    .slice(0, 8);

  const withStores = await Promise.all(
    coming.map(async (s) => ({ ...s, storeId: user.businessId ? await storeOfShift(s, user.businessId) : null })),
  );
  // Clock-in areas of the stores these shifts are at, for the arrival reminder
  const storeIds = [...new Set(withStores.map((s) => s.storeId).filter((id): id is string => !!id))];
  const stores = (
    await Promise.all(
      storeIds.map(async (id) => {
        const fence = await fenceOf(id);
        return fence ? { id, name: fence.name, latitude: fence.latitude, longitude: fence.longitude, radiusMeters: fence.radius } : null;
      }),
    )
  ).filter((s) => s !== null);

  return {
    person: { firstName: user.firstName },
    generatedAt: new Date().toISOString(),
    clockedIn: clocks && open
      ? { since: open.clockIn.toISOString(), onBreakSince: open.breakStartedAt?.toISOString() ?? null, breakMinutes: open.breakMinutes, shiftId: open.shiftId, store: open.location?.name ?? null }
      : null,
    shifts: withStores.map((s) => ({
      id: s.id,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      store: s.location ?? s.rota.location?.name ?? null,
      storeId: s.storeId,
      notes: s.notes,
    })),
    stores: clocks ? stores : [],
    // Whether to remind them to clock in on the Lock Screen
    canClockIn: clocks,
    // For the number on the app's icon
    unread,
  };
}
