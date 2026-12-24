import { RotaStatus } from "@prisma/client";
import prisma from "../lib/db.js";
import { sendPush } from "./push.service.js";
import { findHolidayClashes } from "./shift.service.js";
import { STAFF_ROLES } from "../lib/storeScope.js";
import { MAX_ROTA_WEEKS } from "../validation/rota.schema.js";
import { AppError, ForbiddenError, NotFoundError } from "../lib/errors.js";

const DAY = 24 * 60 * 60 * 1000;

// Rotas run for whole weeks
function assertWholeWeeks(start: Date, end: Date) {
  const days = Math.round((end.getTime() - start.getTime()) / DAY) + 1;
  if (days < 7 || days % 7 !== 0) throw new AppError(400, "A rota has to cover whole weeks");
  if (days / 7 > MAX_ROTA_WEEKS) throw new AppError(400, `A rota can be up to ${MAX_ROTA_WEEKS} weeks long`);
}

export async function createRota(businessId: string, data: { name?: string; startDate: string; endDate: string; locationId?: string }) {
  assertWholeWeeks(new Date(data.startDate), new Date(data.endDate));
  return prisma.rota.create({
    data: {
      businessId,
      name: data.name,
      startDate: new Date(data.startDate),
      endDate: new Date(data.endDate),
      locationId: data.locationId || null,
      status: "DRAFT",
    },
    include: {
      location: { select: { id: true, name: true } },
    },
  });
}

// visibleStoreIds: limit managers to the stores they can see (null for every store)
export async function listRotas(businessId: string, role: string, status?: RotaStatus, locationId?: string, visibleStoreIds?: string[] | null) {
  return prisma.rota.findMany({
    where: {
      businessId,
      ...(role === "EMPLOYEE" ? { status: "PUBLISHED" } : {}),
      ...(status ? { status } : {}),
      ...(locationId ? { locationId } : {}),
      ...(visibleStoreIds && role !== "EMPLOYEE" ? { locationId: { in: locationId ? visibleStoreIds.filter((id) => id === locationId) : visibleStoreIds } } : {}),
    },
    include: {
      _count: { select: { shifts: true } },
      location: { select: { id: true, name: true } },
    },
    orderBy: { startDate: "desc" },
  });
}

export async function getRota(id: string, role: string) {
  const rota = await prisma.rota.findUnique({
    where: { id },
    include: {
      location: { select: { id: true, name: true } },
      shifts: {
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
        orderBy: [{ date: "asc" }, { startTime: "asc" }],
      },
    },
  });
  if (!rota) throw new NotFoundError("Rota");
  if (role === "EMPLOYEE" && rota.status === "DRAFT") {
    throw new ForbiddenError("This rota has not been published yet");
  }
  return rota;
}

export async function updateRota(id: string, data: { name?: string; startDate?: string; endDate?: string; locationId?: string | null }) {
  const rota = await prisma.rota.findUnique({ where: { id } });
  if (!rota) throw new NotFoundError("Rota");
  if (rota.status === "PUBLISHED") {
    throw new AppError(400, "Cannot edit a published rota");
  }

  // A rota keeps the dates it was made with: moving them would leave its shifts outside it, hidden in
  // the builder but still published. (Its length comes from Settings when it's made.)
  const moved = (sent: string | undefined, current: Date) => sent !== undefined && new Date(sent).getTime() !== current.getTime();
  if (moved(data.startDate, rota.startDate) || moved(data.endDate, rota.endDate)) {
    throw new AppError(400, "A rota's dates can't be changed. Start a new rota for other weeks.");
  }

  return prisma.rota.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.locationId !== undefined ? { locationId: data.locationId } : {}),
    },
    include: {
      location: { select: { id: true, name: true } },
    },
  });
}

export async function deleteRota(id: string) {
  const rota = await prisma.rota.findUnique({ where: { id } });
  if (!rota) throw new NotFoundError("Rota");
  if (rota.status === "PUBLISHED") {
    throw new AppError(400, "Cannot delete a published rota");
  }

  await prisma.rota.delete({ where: { id } });
}

export async function publishRota(id: string) {
  const rota = await prisma.rota.findUnique({ where: { id } });
  if (!rota) throw new NotFoundError("Rota");
  if (rota.status === "PUBLISHED") {
    throw new AppError(400, "Rota is already published");
  }

  const published = await prisma.rota.update({
    where: { id },
    data: { status: "PUBLISHED" },
  });

  // The store's staff, plus anyone from elsewhere who has a shift on this rota
  const employees = await prisma.user.findMany({
    where: {
      businessId: rota.businessId,
      active: true,
      OR: [
        { role: { in: STAFF_ROLES }, ...(rota.locationId ? { locationId: rota.locationId } : {}) },
        { shifts: { some: { rotaId: id } } },
      ],
    },
    select: { id: true },
  });

  const startStr = rota.startDate.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const endStr = rota.endDate.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

  if (employees.length > 0) {
    const notifications = employees.map((emp) => ({
      userId: emp.id,
      title: "Rota published",
      body: `The rota for ${startStr} – ${endStr} is out. See your shifts.`,
      data: { type: "ROTA_PUBLISHED", rotaId: id },
    }));
    await prisma.notification.createMany({ data: notifications });
    sendPush(notifications);
  }

  return published;
}

export async function copyRota(sourceId: string, newStartDate: string, businessId: string) {
  const source = await prisma.rota.findUnique({
    where: { id: sourceId },
    include: { shifts: true },
  });
  if (!source) throw new NotFoundError("Source rota");

  const sourceStart = source.startDate.getTime();
  const newStart = new Date(newStartDate).getTime();
  const dayDiff = Math.round((newStart - sourceStart) / (1000 * 60 * 60 * 24));
  const duration = Math.round((source.endDate.getTime() - sourceStart) / (1000 * 60 * 60 * 24));

  const newRota = await prisma.rota.create({
    data: {
      businessId,
      name: source.name ? `${source.name} (copy)` : null,
      startDate: new Date(newStartDate),
      endDate: new Date(new Date(newStartDate).getTime() + duration * 24 * 60 * 60 * 1000),
      locationId: source.locationId,
      status: "DRAFT",
    },
  });

  if (source.shifts.length > 0) {
    const copied = source.shifts.map((shift) => ({
      userId: shift.userId,
      date: new Date(shift.date.getTime() + dayDiff * 24 * 60 * 60 * 1000),
      startTime: shift.startTime,
      endTime: shift.endTime,
      location: shift.location,
      notes: shift.notes,
      categoryId: shift.categoryId,
    }));

    // Anyone on approved holiday in the new week has their shift left open instead
    const clashKeys = new Set((await findHolidayClashes(copied)).map((c) => c.key));
    const clashes = (s: (typeof copied)[number]) =>
      s.userId !== null && clashKeys.has(`${s.userId}|${s.date.toISOString().split("T")[0]}`);

    await prisma.shift.createMany({
      data: copied.map((s) => ({
        ...s,
        rotaId: newRota.id,
        userId: clashes(s) ? null : s.userId,
        status: clashes(s) ? "AVAILABLE" : "ASSIGNED",
      })),
    });
  }

  return prisma.rota.findUnique({
    where: { id: newRota.id },
    include: { _count: { select: { shifts: true } } },
  });
}
