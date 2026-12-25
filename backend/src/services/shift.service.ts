import { Prisma, RotaStatus, ShiftStatus } from "@prisma/client";
import prisma from "../lib/db.js";
import { dayText, notFinished, ukNow } from "../lib/ukTime.js";
import { sendPush } from "./push.service.js";
import { findLocationId, findStoreManagerIds } from "./recipients.service.js";
import { daysAround, shiftHasEnded, shiftsClash, weekBounds } from "../lib/shiftHours.js";
import { shiftsAtStores, STAFF_ROLES, type Store } from "../lib/storeScope.js";
import { AppError, ConflictError, NotFoundError } from "../lib/errors.js";
import { knownRoleIds } from "./category.service.js";

interface CreateShiftInput {
  userId?: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location?: string | null;
  notes?: string | null;
  categoryId?: string | null;
  status?: ShiftStatus;
}

// The role, if it's one of the business's
async function roleFor(businessId: string, id: string | null | undefined) {
  return id && (await knownRoleIds(businessId, [id])).has(id) ? id : null;
}

async function checkApprovedHoliday(userId: string, date: string) {
  const holiday = await prisma.holidayRequest.findFirst({
    where: { userId, date: new Date(date), status: "APPROVED" },
  });
  if (holiday) {
    throw new ConflictError("This employee has an approved holiday on this date");
  }
}

// Returns the subset of assignments that land on an approved holiday, keyed as "userId|YYYY-MM-DD"
export async function findHolidayClashes(assignments: { userId?: string | null; date: Date }[]) {
  const assigned = assignments.filter((a): a is { userId: string; date: Date } => Boolean(a.userId));
  if (assigned.length === 0) return [];

  const holidays = await prisma.holidayRequest.findMany({
    where: {
      status: "APPROVED",
      userId: { in: [...new Set(assigned.map((a) => a.userId))] },
      date: { in: [...new Set(assigned.map((a) => a.date.getTime()))].map((t) => new Date(t)) },
    },
    include: { user: { select: { firstName: true, lastName: true } } },
  });

  const keyOf = (userId: string, date: Date) => `${userId}|${date.toISOString().split("T")[0]}`;
  const byKey = new Map(holidays.map((h) => [keyOf(h.userId, h.date), h]));
  return assigned.flatMap((a) => {
    const holiday = byKey.get(keyOf(a.userId, a.date));
    return holiday ? [{ key: keyOf(a.userId, a.date), holiday }] : [];
  });
}

export async function createShift(rotaId: string, data: CreateShiftInput) {
  const rota = await prisma.rota.findUnique({
    where: { id: rotaId },
    include: { location: { select: { name: true } } },
  });
  if (!rota) throw new NotFoundError("Rota");
  if (rota.status === "PUBLISHED") {
    throw new AppError(400, "Cannot add shifts to a published rota");
  }

  if (data.userId) {
    await checkApprovedHoliday(data.userId, data.date);
    await checkTimeConflict(data.userId, data.date, data.startTime, data.endTime);
  }

  const shiftLocation = data.location ?? rota.location?.name ?? null;

  return prisma.shift.create({
    data: {
      rotaId,
      userId: data.userId || null,
      date: new Date(data.date),
      startTime: data.startTime,
      endTime: data.endTime,
      location: shiftLocation,
      notes: data.notes || null,
      categoryId: await roleFor(rota.businessId, data.categoryId),
      status: data.status || "ASSIGNED",
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, locationId: true, categoryId: true, category: { select: { id: true, name: true, color: true } } } },
      category: { select: { id: true, name: true, color: true } },
    },
  });
}

export async function updateShift(id: string, data: Partial<CreateShiftInput>) {
  const shift = await prisma.shift.findUnique({
    where: { id },
    include: { rota: true },
  });
  if (!shift) throw new NotFoundError("Shift");

  if (data.userId && data.userId !== shift.userId) {
    const dateStr = data.date || shift.date.toISOString().split("T")[0];
    await checkApprovedHoliday(data.userId, dateStr);
    await checkTimeConflict(
      data.userId,
      dateStr,
      data.startTime || shift.startTime,
      data.endTime || shift.endTime,
      id,
    );
  }

  let autoStatus = data.status;
  if (data.userId !== undefined) {
    if (!data.userId) {
      autoStatus = "AVAILABLE";
    } else if (autoStatus === "AVAILABLE" || (!autoStatus && shift.status === "AVAILABLE")) {
      autoStatus = "ASSIGNED";
    }
  }

  return prisma.shift.update({
    where: { id },
    data: {
      ...(data.userId !== undefined ? { userId: data.userId || null } : {}),
      // A different person (or nobody) means any cross-store approval no longer applies
      ...(data.userId !== undefined && (data.userId || null) !== shift.userId ? { crossStoreStatus: "NONE", requestedById: null } : {}),
      ...(data.date ? { date: new Date(data.date) } : {}),
      ...(data.startTime ? { startTime: data.startTime } : {}),
      ...(data.endTime ? { endTime: data.endTime } : {}),
      ...(data.location !== undefined ? { location: data.location || null } : {}),
      ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
      ...(data.categoryId !== undefined ? { categoryId: await roleFor(shift.rota.businessId, data.categoryId) } : {}),
      ...(autoStatus ? { status: autoStatus } : {}),
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, locationId: true, categoryId: true, category: { select: { id: true, name: true, color: true } } } },
      category: { select: { id: true, name: true, color: true } },
    },
  });
}

export async function deleteShift(id: string) {
  const shift = await prisma.shift.findUnique({ where: { id } });
  if (!shift) throw new NotFoundError("Shift");

  await prisma.shift.delete({ where: { id } });
}

export async function bulkCreateShifts(rotaId: string, shifts: CreateShiftInput[]) {
  const rota = await prisma.rota.findUnique({
    where: { id: rotaId },
    include: { location: { select: { name: true } } },
  });
  if (!rota) throw new NotFoundError("Rota");
  if (rota.status === "PUBLISHED") {
    throw new AppError(400, "Cannot add shifts to a published rota");
  }

  for (const s of shifts) {
    if (s.userId) {
      await checkApprovedHoliday(s.userId, s.date);
      await checkTimeConflict(s.userId, s.date, s.startTime, s.endTime);
    }
  }

  const roles = await knownRoleIds(rota.businessId, shifts.map((s) => s.categoryId));
  const created = await prisma.shift.createMany({
    data: shifts.map((s) => ({
      rotaId,
      userId: s.userId || null,
      date: new Date(s.date),
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.location ?? rota.location?.name ?? null,
      notes: s.notes || null,
      categoryId: s.categoryId && roles.has(s.categoryId) ? s.categoryId : null,
      status: s.status || "ASSIGNED",
    })),
  });

  return { count: created.count };
}

export async function getShiftsForUser(userId: string, from?: string, to?: string) {
  return prisma.shift.findMany({
    where: {
      userId,
      // Shifts at another store waiting for their home manager's approval aren't theirs yet
      crossStoreStatus: { not: "PENDING" },
      ...(from || to
        ? {
            date: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
      rota: { status: "PUBLISHED" },
    },
    include: {
      rota: { select: { id: true, startDate: true, endDate: true, status: true } },
      user: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
}

// Who's working over some days, for staff (the calendar, "See who's on that day"): published shifts with
// someone on them, at their home store and, on a day they work somewhere else, that store too. Names and
// times only, no notes.
export async function getTeamShifts(userId: string, from: string, to: string) {
  const days = { gte: new Date(from), lte: new Date(to) };
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { businessId: true, location: { select: { id: true, name: true } } },
  });
  if (!me?.businessId) return [];
  const mine = await prisma.shift.findMany({
    where: { userId, date: days, crossStoreStatus: { not: "PENDING" }, rota: { businessId: me.businessId, status: "PUBLISHED" } },
    select: { date: true, location: true, rota: { select: { location: { select: { id: true, name: true } } } } },
  });
  // The days they're at each store that isn't their own
  const away = new Map<string, Date[]>();
  for (const s of mine) {
    const name = s.location ?? s.rota?.location?.name;
    if (name && name !== me.location?.name) away.set(name, [...(away.get(name) ?? []), s.date]);
  }
  const awayStores = away.size
    ? await prisma.location.findMany({ where: { businessId: me.businessId, name: { in: [...away.keys()] } }, select: { id: true, name: true } })
    : [];
  const where = [
    ...(me.location ? [shiftsAtStores([me.location])] : []),
    ...awayStores.map((store) => ({ AND: [{ date: { in: away.get(store.name)! } }, shiftsAtStores([store])] })),
  ];
  if (!where.length) return [];
  return prisma.shift.findMany({
    where: {
      date: days,
      userId: { not: null },
      crossStoreStatus: { not: "PENDING" },
      rota: { businessId: me.businessId, status: "PUBLISHED" },
      AND: [{ OR: where }],
    },
    select: {
      id: true,
      date: true,
      startTime: true,
      endTime: true,
      location: true,
      status: true,
      userId: true,
      user: { select: { id: true, firstName: true, lastName: true } },
      rota: { select: { id: true, location: { select: { name: true } } } },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
}

export async function getAllShifts(businessId: string, from?: string, to?: string, location?: string, stores?: Store[] | null) {
  return prisma.shift.findMany({
    where: {
      rota: {
        businessId,
        status: "PUBLISHED",
      },
      ...(location ? { location } : {}),
      ...(stores ? { AND: [shiftsAtStores(stores)] } : {}),
      ...(from || to
        ? {
            date: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, locationId: true, categoryId: true, category: { select: { id: true, name: true, color: true } } } },
      category: { select: { id: true, name: true, color: true } },
      rota: { select: { id: true, startDate: true, endDate: true, status: true, location: { select: { name: true } } } },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
}

export async function getAvailableShifts(businessId: string, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { location: { select: { name: true } }, workStores: { select: { location: { select: { name: true } } } } },
  });

  // Open shifts at their home store and any store they also work at (plus shifts with no store)
  const storeNames = [user?.location?.name, ...(user?.workStores.map((w) => w.location.name) ?? [])].filter(
    (name): name is string => Boolean(name),
  );
  // From the start of today (UK); today's shifts stay until they finish
  const now = ukNow();
  const shifts = await prisma.shift.findMany({
    where: {
      rota: { businessId, status: "PUBLISHED" },
      status: "AVAILABLE",
      date: { gte: now.start },
      ...(storeNames.length ? { OR: [{ location: { in: storeNames } }, { location: null }] } : {}),
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true } },
      rota: { select: { id: true, startDate: true, endDate: true } },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  return shifts.filter((s) => notFinished(s, now));
}

export async function claimShift(shiftId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    // One claim at a time per person, so claiming two overlapping shifts at once can't pass both checks below
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;

    const shift = await tx.shift.findUnique({
      where: { id: shiftId },
      include: { rota: true },
    });

    const claimer = await tx.user.findUnique({ where: { id: userId }, select: { businessId: true } });
    if (!shift || shift.rota.businessId !== claimer?.businessId || shift.rota.status !== "PUBLISHED") {
      throw new NotFoundError("Shift");
    }
    if (shift.status !== "AVAILABLE") {
      throw new ConflictError("This shift is no longer available");
    }
    if (shiftHasEnded(shift)) {
      throw new ConflictError("This shift has already finished");
    }

    const holiday = await tx.holidayRequest.findFirst({
      where: { userId, date: shift.date, status: "APPROVED" },
    });
    if (holiday) {
      throw new ConflictError("You have an approved holiday on this date");
    }

    await checkTimeConflictTx(tx, userId, shift.date.toISOString().split("T")[0], shift.startTime, shift.endTime);

    const newStatus: ShiftStatus = "ADDITIONAL";

    // Only if it's still open: someone else may have claimed it since it was read above
    const { count } = await tx.shift.updateMany({
      where: { id: shiftId, status: "AVAILABLE" },
      data: { userId, status: newStatus },
    });
    if (!count) throw new ConflictError("This shift is no longer available");

    const claimed = await tx.shift.findUniqueOrThrow({
      where: { id: shiftId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    const claimingUser = await tx.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true },
    });

    // The owner and whoever runs the shift's store
    const storeId = (await findLocationId(shift.rota.businessId, shift.location)) ?? shift.rota.locationId;
    const managerIds = await findStoreManagerIds(shift.rota.businessId, storeId, userId);

    const notifications = [
      ...managerIds.map((id) => ({
        userId: id,
        title: "Shift claimed",
        body: `${claimingUser?.firstName} ${claimingUser?.lastName} claimed the ${shift.startTime}–${shift.endTime} shift on ${dayText(shift.date)}.`,
        data: JSON.stringify({ type: "SHIFT_CLAIMED", shiftId }),
      })),
    ];

    if (notifications.length > 0) {
      await tx.notification.createMany({ data: notifications });
    }

    return claimed;
  });
}

export async function requestCover(shiftId: string) {
  const shift = await prisma.shift.findUnique({
    where: { id: shiftId },
    include: { rota: true },
  });
  if (!shift) throw new NotFoundError("Shift");
  if (shift.status !== "AVAILABLE") {
    throw new AppError(400, "Only available shifts can be put up for cover");
  }

  const employees = await prisma.user.findMany({
    where: {
      businessId: shift.rota.businessId,
      role: { in: STAFF_ROLES },
      active: true,
      // Staff based at the store, who also work there, or who have no store
      ...(shift.location
        ? {
            OR: [
              { location: { name: shift.location } },
              { workStores: { some: { location: { name: shift.location } } } },
              { locationId: null },
            ],
          }
        : {}),
    },
    select: { id: true },
  });

  if (employees.length > 0) {
    const notifications = employees.map((emp) => ({
      userId: emp.id,
      title: "Shift available",
      body: `A shift on ${dayText(shift.date)} (${shift.startTime}–${shift.endTime}${shift.location ? ` at ${shift.location}` : ""}) needs cover. Check the Shift Pot to claim it.`,
      data: { type: "SHIFT_COVER", shiftId },
    }));
    await prisma.notification.createMany({ data: notifications });
    sendPush(notifications);
  }

  return { notified: employees.length };
}

export async function syncShifts(
  rotaId: string,
  shifts: { userId?: string | null; date: string; startTime: string; endTime: string; location?: string | null; notes?: string | null; categoryId?: string | null; status?: ShiftStatus }[],
  // The ids of the shifts these edits started from. Saving is refused if someone else has saved the rota since.
  basedOn?: string[],
) {
  const rota = await prisma.rota.findUnique({ where: { id: rotaId }, include: { location: { select: { name: true } } } });
  if (!rota) throw new NotFoundError("Rota");
  if (rota.status === "PUBLISHED") {
    throw new AppError(400, "Cannot modify shifts on a published rota");
  }

  const clashes = await findHolidayClashes(shifts.map((s) => ({ userId: s.userId, date: new Date(s.date) })));
  if (clashes.length > 0) {
    const { holiday } = clashes[0];
    const more = clashes.length > 1 ? ` (and ${clashes.length - 1} more)` : "";
    throw new ConflictError(
      `${holiday.user.firstName} ${holiday.user.lastName} has an approved holiday on ${dayText(holiday.date)}${more}. Unassign them before saving.`,
    );
  }

  const withStore = shifts.map((s) => ({ ...s, location: s.location || rota.location?.name || null }));
  const doubleBooked = await findDoubleBooking(rotaId, withStore);
  if (doubleBooked) throw new ConflictError(`${doubleBooked}. Change one of the shifts before saving.`);

  const roles = await knownRoleIds(rota.businessId, shifts.map((s) => s.categoryId));

  // Saving replaces every shift, so carry over cross-store approvals for shifts that haven't changed
  const existing = await prisma.shift.findMany({
    where: { rotaId, crossStoreStatus: { not: "NONE" } },
    select: { userId: true, date: true, startTime: true, endTime: true, location: true, crossStoreStatus: true, requestedById: true },
  });
  const key = (s: { userId?: string | null; date: string | Date; startTime: string; endTime: string; location: string | null }) =>
    `${s.userId}|${new Date(s.date).toISOString().split("T")[0]}|${s.startTime}|${s.endTime}|${s.location}`;
  const approvals = new Map(existing.map((s) => [key(s), s]));

  return prisma.$transaction(async (tx) => {
    // One save at a time, as two at once would each add their own shifts
    const [locked] = await tx.$queryRaw<{ status: RotaStatus }[]>`SELECT status FROM "Rota" WHERE id = ${rotaId} FOR NO KEY UPDATE`;
    if (!locked) throw new NotFoundError("Rota");
    if (locked.status === "PUBLISHED") {
      throw new AppError(400, "Cannot modify shifts on a published rota");
    }
    if (basedOn) {
      const current = await tx.shift.findMany({ where: { rotaId }, select: { id: true } });
      const expected = new Set(basedOn);
      if (current.length !== expected.size || current.some((s) => !expected.has(s.id))) {
        throw new AppError(409, "Someone else has changed this rota since you opened it", "ROTA_CHANGED");
      }
    }

    await tx.shift.deleteMany({ where: { rotaId } });

    if (withStore.length > 0) {
      await tx.shift.createMany({
        data: withStore.map((s) => {
          const approval = s.userId ? approvals.get(key(s)) : undefined;
          return {
            rotaId,
            userId: s.userId || null,
            date: new Date(s.date),
            startTime: s.startTime,
            endTime: s.endTime,
            location: s.location,
            notes: s.notes || null,
            categoryId: s.categoryId && roles.has(s.categoryId) ? s.categoryId : null,
            status: s.status || "ASSIGNED",
            ...(approval ? { crossStoreStatus: approval.crossStoreStatus, requestedById: approval.requestedById } : {}),
          };
        }),
      });
    }
  });
}

export async function createAdditionalShift(
  businessId: string,
  data: { userId?: string | null; date: string; startTime: string; endTime: string; location?: string | null; notes?: string | null; categoryId?: string | null },
  // False while the shift waits for another store's approval; they're told once it's approved
  notifyEmployee = true,
) {
  // No one assigned makes it an open shift that staff can pick up
  if (data.userId) {
    await checkApprovedHoliday(data.userId, data.date);
    await checkTimeConflict(data.userId, data.date, data.startTime, data.endTime);
  }

  const shiftDate = new Date(data.date);

  // Use a published rota for the shift's store covering that date, creating one if needed
  const locationId = await findLocationId(businessId, data.location ?? null);
  let rota = await prisma.rota.findFirst({
    where: {
      businessId,
      status: "PUBLISHED",
      locationId,
      startDate: { lte: shiftDate },
      endDate: { gte: shiftDate },
    },
  });

  if (!rota) {
    // As long as the store's rotas (Settings › Rota length), from the Monday of the shift's week
    // (a Sunday belongs to the week before it)
    const [store, business] = await Promise.all([
      locationId ? prisma.location.findUnique({ where: { id: locationId }, select: { rotaWeeks: true } }) : null,
      prisma.business.findUnique({ where: { id: businessId }, select: { rotaWeeks: true } }),
    ]);
    const weeks = store?.rotaWeeks ?? business?.rotaWeeks ?? 2;
    const start = weekBounds(data.date).start;
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + weeks * 7 - 1);

    rota = await prisma.rota.create({
      data: {
        businessId,
        locationId,
        name: "Additional Shifts",
        startDate: start,
        endDate: end,
        status: "PUBLISHED",
      },
    });
  }

  const shift = await prisma.shift.create({
    data: {
      rotaId: rota.id,
      userId: data.userId || null,
      date: shiftDate,
      startTime: data.startTime,
      endTime: data.endTime,
      location: data.location || null,
      notes: data.notes || null,
      categoryId: await roleFor(businessId, data.categoryId),
      status: data.userId ? "ADDITIONAL" : "AVAILABLE",
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, locationId: true, categoryId: true, category: { select: { id: true, name: true, color: true } } } },
      category: { select: { id: true, name: true, color: true } },
    },
  });

  if (!data.userId || !notifyEmployee) return shift;

  const dateStr = shiftDate.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const notification = {
    userId: data.userId,
    title: "Additional shift",
    body: `You've been given an additional shift on ${dateStr}, ${data.startTime}–${data.endTime}${shift.location ? ` at ${shift.location}` : ""}.`,
    data: { type: "SHIFT_ADDITIONAL", shiftId: shift.id },
  };
  await prisma.notification.create({ data: notification });
  sendPush([notification]);

  return shift;
}

async function checkTimeConflict(
  userId: string,
  date: string,
  startTime: string,
  endTime: string,
  excludeShiftId?: string,
) {
  const conflicts = await prisma.shift.findMany({
    where: {
      userId,
      // Neighbouring days too, for shifts that run past midnight
      date: daysAround(date),
      status: { not: "AVAILABLE" },
      ...(excludeShiftId ? { id: { not: excludeShiftId } } : {}),
    },
  });

  for (const existing of conflicts) {
    if (shiftsClash({ date, startTime, endTime }, existing)) {
      throw new ConflictError(
        `They're already working ${existing.startTime}–${existing.endTime} on ${dayText(existing.date)}`,
      );
    }
  }
}

async function checkTimeConflictTx(
  tx: Prisma.TransactionClient,
  userId: string,
  date: string,
  startTime: string,
  endTime: string,
) {
  const conflicts = await tx.shift.findMany({
    where: {
      userId,
      // Neighbouring days too, for shifts that run past midnight
      date: daysAround(date),
      status: { not: "AVAILABLE" },
    },
  });

  for (const existing of conflicts) {
    if (shiftsClash({ date, startTime, endTime }, existing)) {
      throw new ConflictError(`You're already working ${existing.startTime}–${existing.endTime} on ${dayText(existing.date)}`);
    }
  }
}

// What a shift looked like at a point in time, for the activity log
export async function getShiftSnapshot(id: string) {
  const shift = await prisma.shift.findUnique({
    where: { id },
    include: { user: { select: { firstName: true, lastName: true } } },
  });
  if (!shift) throw new NotFoundError("Shift");
  return {
    assignee: shift.user ? `${shift.user.firstName} ${shift.user.lastName}` : null,
    date: shift.date.toISOString().split("T")[0],
    startTime: shift.startTime,
    endTime: shift.endTime,
    location: shift.location,
  };
}

// The store a shift belongs to: its own location, falling back to its rota's
export async function getShiftStore(id: string, businessId: string) {
  const shift = await prisma.shift.findUnique({
    where: { id },
    select: { location: true, rota: { select: { businessId: true, location: { select: { name: true } } } } },
  });
  if (!shift || shift.rota.businessId !== businessId) throw new NotFoundError("Shift");
  return shift.location ?? shift.rota.location?.name ?? null;
}

export async function getShiftAssigneeId(id: string) {
  const shift = await prisma.shift.findUnique({ where: { id }, select: { userId: true } });
  if (!shift) throw new NotFoundError("Shift");
  return shift.userId;
}

// Finds the first time someone in these shifts would be working two overlapping shifts on the same day,
// within these shifts or against their shifts on other rotas at any store (open shifts don't count).
// Returns a message describing the clash, or null.
export async function findDoubleBooking(
  rotaId: string,
  shifts: { userId?: string | null; date: string | Date; startTime: string; endTime: string; location?: string | null }[],
) {
  const assigned = shifts
    .filter((s): s is typeof s & { userId: string } => Boolean(s.userId))
    .map((s) => ({ ...s, day: new Date(s.date).toISOString().split("T")[0] }));
  if (!assigned.length) return null;

  const others = await prisma.shift.findMany({
    where: {
      rotaId: { not: rotaId },
      userId: { in: [...new Set(assigned.map((s) => s.userId))] },
      // From the day before to the day after, for shifts that run past midnight
      date: { gte: daysAround(assigned.map((s) => s.day).sort()[0]).gte, lte: daysAround(assigned.map((s) => s.day).sort().slice(-1)[0]).lte },
      status: { not: "AVAILABLE" },
    },
    select: { userId: true, date: true, startTime: true, endTime: true, location: true, rota: { select: { location: { select: { name: true } } } } },
  });
  // Grouped by person, as a rota can hold a few hundred shifts
  const all = [
    ...assigned.map((s, i) => ({ ...s, index: i, store: s.location ?? null })),
    ...others.map((s) => ({
      userId: s.userId!,
      day: s.date.toISOString().split("T")[0],
      startTime: s.startTime,
      endTime: s.endTime,
      index: -1,
      store: s.location || s.rota.location?.name || null,
    })),
  ];

  const byPerson = new Map<string, typeof all>();
  for (const s of all) byPerson.set(s.userId, [...(byPerson.get(s.userId) ?? []), s]);

  for (const shift of all.filter((s) => s.index >= 0)) {
    const clash = byPerson.get(shift.userId)!.find((other) => {
      if (other === shift) return false;
      // Count each pair within these shifts once
      if (other.index >= 0 && other.index < shift.index) return false;
      return shiftsClash({ ...shift, date: shift.day }, { ...other, date: other.day });
    });
    if (clash) {
      const user = await prisma.user.findUnique({ where: { id: shift.userId }, select: { firstName: true, lastName: true } });
      const day = dayText(clash.day);
      return `${user?.firstName} ${user?.lastName} is already working ${clash.startTime}–${clash.endTime}${clash.store ? ` at ${clash.store}` : ""} on ${day}`;
    }
  }
  return null;
}

export async function getRotaShifts(rotaId: string) {
  return prisma.shift.findMany({
    where: { rotaId },
    include: { user: { select: { id: true, firstName: true, lastName: true } } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
}
