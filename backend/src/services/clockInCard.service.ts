import prisma from "../lib/db.js";
import logger from "../lib/logger.js";
import { apnsEnabled, sendCard, tokenGone, wrongService, type ApnsEnv } from "../lib/apns.js";
import { CLOSED, closedBecause } from "../lib/billing.js";
import { londonParts, shiftMinutes, toMinutes } from "../lib/clock.js";
import { londonInstant } from "./appDevice.service.js";

// The card to clock in on iPhones' Lock Screens, from 15 minutes before a shift. The app plans them
// itself, but only while it's open, so this starts the ones it couldn't know about (a shift given or moved
// since, even minutes before it starts) and all of them on iPhones too old to plan ahead.

const LEAD_MINUTES = 15;

// The app names cards the same way (ClockInCard.swift). With the time, so a shift that moves gets a new one.
const cardKey = (shiftId: string, startsAt: Date) => `${shiftId} ${Math.floor(startsAt.getTime() / 1000)}`;

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// What the phone told us: its token for starting cards, and the shifts it has one for
export async function setCards(deviceId: string, cards: { token: string | null; environment: ApnsEnv; planned: string[] }) {
  await prisma.appDevice.update({
    where: { id: deviceId },
    data: { cardToken: cards.token, cardsPlanned: cards.planned, apnsEnv: cards.environment },
  });
}

export async function sendDueCards(now = new Date()) {
  if (!apnsEnabled) return;
  // The minutes a shift could start at, by date, as they can run past midnight
  const starts = new Map<string, string[]>();
  for (let i = 1; i <= LEAD_MINUTES; i++) {
    const { date, minutes } = londonParts(new Date(now.getTime() + i * 60_000));
    starts.set(date, [...(starts.get(date) ?? []), hhmm(minutes)]);
  }
  const shifts = await prisma.shift.findMany({
    where: {
      OR: [...starts].map(([date, times]) => ({ date: new Date(`${date}T00:00:00Z`), startTime: { in: times } })),
      crossStoreStatus: { not: "PENDING" },
      rota: { status: "PUBLISHED" },
      // Not clocked in for it already, or finished and gone
      timeEntries: { none: {} },
      user: {
        active: true,
        business: { features: { has: "TIMESHEETS" } },
        appDevices: { some: { cardToken: { not: null } } },
        timeEntries: { none: { status: "OPEN" } },
      },
    },
    select: {
      id: true,
      date: true,
      startTime: true,
      endTime: true,
      location: true,
      rota: { select: { location: { select: { name: true } } } },
      user: {
        select: {
          signedOutAt: true,
          business: { select: CLOSED },
          appDevices: { where: { cardToken: { not: null } }, select: { id: true, createdAt: true, cardToken: true, apnsEnv: true, cardsPlanned: true, cardsSent: true } },
        },
      },
    },
  });

  await Promise.all(
    shifts.flatMap((shift) => {
      const { user } = shift;
      if (!user || closedBecause(user.business)) return [];
      const startsAt = londonInstant(shift.date.toISOString().slice(0, 10), toMinutes(shift.startTime));
      const key = cardKey(shift.id, startsAt);
      const card = {
        shiftId: shift.id,
        text: `${shift.startTime}–${shift.endTime}`,
        store: shift.location ?? shift.rota.location?.name ?? null,
        startsAt,
        endsAt: new Date(startsAt.getTime() + shiftMinutes(shift.startTime, shift.endTime) * 60_000),
      };
      return user.appDevices
        .filter((d) => !d.cardsPlanned.includes(key) && !d.cardsSent.includes(key))
        // Signed out everywhere since
        .filter((d) => !user.signedOutAt || d.createdAt > user.signedOutAt)
        .map((d) => startCard(d.id, d.cardToken!, (d.apnsEnv as ApnsEnv) ?? "production", key, card));
    }),
  );
}

async function startCard(deviceId: string, token: string, environment: ApnsEnv, key: string, card: Parameters<typeof sendCard>[2]) {
  // Noted first, and only once, so two servers running for a moment during a deploy don't both send it
  const claimed = await prisma.appDevice.updateMany({
    where: { id: deviceId, NOT: { cardsSent: { has: key } } },
    data: { cardsSent: { push: key } },
  });
  if (!claimed.count) return;
  try {
    let result = await sendCard(token, environment, card);
    if (wrongService(result)) result = await sendCard(token, environment === "production" ? "sandbox" : "production", card);
    if (tokenGone(result)) {
      await prisma.appDevice.updateMany({ where: { id: deviceId, cardToken: token }, data: { cardToken: null } });
    } else if (result.status !== 200) {
      logger.warn({ status: result.status, reason: result.reason, deviceId }, "iPhone clock-in card refused");
    }
  } catch (err) {
    logger.warn({ err, deviceId }, "iPhone clock-in card failed");
    // It may not have got there: tried again on the next run
    const device = await prisma.appDevice.findUnique({ where: { id: deviceId }, select: { cardsSent: true } });
    if (device) await prisma.appDevice.updateMany({ where: { id: deviceId }, data: { cardsSent: device.cardsSent.filter((k) => k !== key) } });
  }
}

// Keys end with when the shift started, so ones from before yesterday can go
export async function forgetOldCards(now = new Date()) {
  const before = now.getTime() / 1000 - 2 * 86_400;
  const devices = await prisma.appDevice.findMany({ where: { NOT: { cardsSent: { isEmpty: true } } }, select: { id: true, cardsSent: true } });
  for (const d of devices) {
    const keep = d.cardsSent.filter((k) => Number(k.split(" ")[1]) > before);
    if (keep.length < d.cardsSent.length) await prisma.appDevice.updateMany({ where: { id: d.id }, data: { cardsSent: keep } });
  }
}
