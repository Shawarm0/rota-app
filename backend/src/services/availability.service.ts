import type { Request } from "express";
import prisma from "../lib/db.js";
import { NotFoundError } from "../lib/errors.js";
import { londonParts } from "../lib/clock.js";

// When people can and can't work. Staff set their own; managers see everyone's while building rotas.

const select = { id: true, userId: true, dayOfWeek: true, date: true, kind: true, startTime: true, endTime: true, note: true } as const;

// Their weekly pattern and the one-off dates still to come
export async function mine(userId: string) {
  const today = new Date(`${londonParts(new Date()).date}T00:00:00Z`);
  return prisma.availability.findMany({
    where: { userId, OR: [{ dayOfWeek: { not: null } }, { date: { gte: today } }] },
    orderBy: [{ dayOfWeek: "asc" }, { date: "asc" }],
    select,
  });
}

// Replaces the weekly pattern; days left out are "any time"
export async function saveWeekly(
  userId: string,
  days: { dayOfWeek: number; kind: "UNAVAILABLE" | "ONLY"; startTime?: string | null; endTime?: string | null }[],
) {
  // One rule per day: the last one given wins
  const byDay = new Map(days.map((d) => [d.dayOfWeek, d]));
  await prisma.$transaction([
    prisma.availability.deleteMany({ where: { userId, dayOfWeek: { not: null } } }),
    prisma.availability.createMany({
      data: [...byDay.values()].map((d) => ({
        userId,
        dayOfWeek: d.dayOfWeek,
        kind: d.kind,
        // A day off all day has no times
        startTime: d.kind === "ONLY" ? d.startTime ?? null : null,
        endTime: d.kind === "ONLY" ? d.endTime ?? null : null,
      })),
    }),
  ]);
  return mine(userId);
}

// A date they can't work (all day, or between two times)
export async function addDate(userId: string, input: { date: string; startTime?: string | null; endTime?: string | null; note?: string | null }) {
  return prisma.availability.create({
    data: {
      userId,
      date: new Date(`${input.date}T00:00:00Z`),
      kind: "UNAVAILABLE",
      startTime: input.startTime || null,
      endTime: input.endTime || null,
      note: input.note || null,
    },
    select,
  });
}

export async function removeDate(userId: string, id: string) {
  const { count } = await prisma.availability.deleteMany({ where: { id, userId, date: { not: null } } });
  if (!count) throw new NotFoundError("Date");
}

// Everyone in the business: weekly patterns plus dates in the range
export async function forTeam(req: Request, from: string, to: string) {
  const businessId = req.user!.businessId;
  if (!businessId) return [];
  return prisma.availability.findMany({
    where: {
      user: { businessId, active: true },
      OR: [{ dayOfWeek: { not: null } }, { date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } }],
    },
    select,
  });
}
