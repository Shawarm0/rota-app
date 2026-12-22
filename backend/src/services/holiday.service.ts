import prisma from "../lib/db.js";
import { findStoreManagerIds } from "./recipients.service.js";
import { sendPush } from "./push.service.js";
import { AppError, ForbiddenError, NotFoundError } from "../lib/errors.js";
import { dayText, ukNow } from "../lib/ukTime.js";

export async function requestHoliday(userId: string, data: { date: string; days?: number; shiftId?: string | null; reason?: string | null }) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { businessId: true, locationId: true, role: true, firstName: true, lastName: true } });
  if (!user) throw new NotFoundError("User");

  const numDays = data.days || 1;
  const startDate = new Date(data.date);
  const dates: Date[] = [];
  for (let i = 0; i < numDays; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    dates.push(d);
  }

  if (dates[0] < ukNow().start) throw new AppError(400, "That day has already gone. Pick today or later.");

  // Already clocked in for that shift (or another that day): it's started, so it's leaving early, not a day off
  const clocked = await prisma.timeEntry.findFirst({
    where: { userId, OR: [...(data.shiftId ? [{ shiftId: data.shiftId }] : []), { shift: { userId, date: { in: dates } } }] },
    select: { id: true, status: true },
  });
  if (clocked) {
    throw new AppError(
      400,
      clocked.status === "OPEN"
        ? "You've already clocked in for this shift. If you need to go, use \"Need to leave early?\" on your clock card so your manager knows."
        : "You've already worked a shift that day, so it can't be a day off. Talk to your manager.",
    );
  }

  for (const date of dates) {
    const existing = await prisma.holidayRequest.findFirst({
      where: { userId, date, status: { in: ["PENDING", "APPROVED"] } },
    });
    if (existing) {
      throw new AppError(400, `You already have a holiday request for ${dayText(date)}`);
    }
  }

  const requests: Awaited<ReturnType<typeof prisma.holidayRequest.create>>[] = [];
  for (const date of dates) {
    const request = await prisma.holidayRequest.create({
      data: {
        userId,
        date,
        shiftId: data.shiftId || null,
        reason: data.reason || null,
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true } },
        shift: true,
      },
    });
    requests.push(request);
  }

  // Tell everyone who can decide the request: the owner and the store's managers, plus the store's
  // assistant managers for regular staff. A store manager's own leave goes to the owner only.
  let recipientIds: string[];
  if (user.role === "MANAGER") {
    const owners = await prisma.user.findMany({ where: { businessId: user.businessId, role: "OWNER", active: true }, select: { id: true } });
    recipientIds = owners.map((o) => o.id);
  } else {
    const assistants = await prisma.user.findMany({
      where: {
        businessId: user.businessId,
        active: true,
        isAssistantManager: true,
        id: { not: userId },
        // Store-based assistant managers only hear about their own store's staff
        OR: [{ locationId: null }, ...(user.locationId ? [{ locationId: user.locationId }] : [])],
      },
      select: { id: true },
    });
    recipientIds = [
      ...new Set([...(await findStoreManagerIds(user.businessId!, user.locationId, userId)), ...assistants.map((a) => a.id)]),
    ];
  }
  const managers = recipientIds.map((id) => ({ id }));

  if (managers.length > 0) {
    const dateRange = numDays === 1
      ? dayText(startDate)
      : `${dayText(startDate)} to ${dayText(dates[dates.length - 1])}`;
    const notifications = managers.map((m) => ({
      userId: m.id,
      title: "Holiday request",
      body: `${user.firstName} ${user.lastName} asked for ${numDays === 1 ? "a day" : `${numDays} days`} off: ${dateRange}.${data.reason ? ` "${data.reason}"` : ""}`,
      data: { type: "HOLIDAY_REQUEST", holidayRequestId: requests[0].id },
    }));
    await prisma.notification.createMany({ data: notifications });
    sendPush(notifications);
  }

  return requests;
}

// Their shifts that day that they've clocked in for, which approving a day off leaves with them
type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
async function workedShiftsOn(tx: Tx, userId: string, date: Date) {
  return tx.shift.count({ where: { userId, date, status: { not: "AVAILABLE" }, timeEntries: { some: {} } } });
}

export async function approveHoliday(requestId: string, notify = true) {
  const request = await prisma.holidayRequest.findUnique({
    where: { id: requestId },
    include: { shift: true, user: true },
  });
  if (!request) throw new NotFoundError("Holiday request");
  if (request.status !== "PENDING") {
    throw new AppError(400, `Cannot approve a ${request.status.toLowerCase()} request`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const approved = await tx.holidayRequest.update({
      where: { id: requestId },
      data: { status: "APPROVED" },
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
    });

    await tx.shift.updateMany({
      where: {
        userId: request.userId,
        date: request.date,
        status: { not: "AVAILABLE" },
        // Shifts they've clocked in for stay theirs: they've worked (or are working) them
        timeEntries: { none: {} },
      },
      data: { status: "AVAILABLE", userId: null, crossStoreStatus: "NONE", requestedById: null },
    });

    return { ...approved, workedShifts: await workedShiftsOn(tx, request.userId, request.date) };
  });

  if (notify) {
    await notifyDecision(request.userId, requestId, [request.date], "APPROVED");
    await notifyOtherStores(request.userId, [request.date]);
  }
  return updated;
}

export async function rejectHoliday(requestId: string, reason?: string, notify = true) {
  const request = await prisma.holidayRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new NotFoundError("Holiday request");
  if (request.status !== "PENDING") {
    throw new AppError(400, `Cannot reject a ${request.status.toLowerCase()} request`);
  }

  const updated = await prisma.holidayRequest.update({
    where: { id: requestId },
    data: { status: "REJECTED" },
    include: { user: { select: { id: true, firstName: true, lastName: true } } },
  });

  if (notify) await notifyDecision(request.userId, requestId, [request.date], "REJECTED", reason);

  return updated;
}

export async function cancelHoliday(requestId: string, userId: string) {
  const request = await prisma.holidayRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new NotFoundError("Holiday request");
  if (request.userId !== userId) throw new ForbiddenError("You can only cancel your own requests");
  if (request.status !== "PENDING") {
    throw new AppError(400, "Can only cancel pending requests");
  }

  return prisma.holidayRequest.update({
    where: { id: requestId },
    data: { status: "CANCELLED" },
  });
}

export async function updateHoliday(requestId: string, data: { date?: string; reason?: string | null; status?: "PENDING" | "APPROVED" | "REJECTED"; declineReason?: string }, notify = true) {
  const request = await prisma.holidayRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new NotFoundError("Holiday request");

  if (data.date) {
    const newDate = new Date(data.date);

    const existingHoliday = await prisma.holidayRequest.findFirst({
      where: {
        userId: request.userId,
        date: newDate,
        status: { in: ["PENDING", "APPROVED"] },
        id: { not: requestId },
      },
    });
    if (existingHoliday) {
      throw new AppError(400, "This person already has a holiday request on that date");
    }

    const assignedShift = await prisma.shift.findFirst({
      where: {
        userId: request.userId,
        date: newDate,
        status: { not: "AVAILABLE" },
      },
    });
    if (assignedShift) {
      throw new AppError(400, "This person has a shift on that date — please unassign it before moving their holiday");
    }
  }

  const effectiveDate = data.date ? new Date(data.date) : request.date;

  if (data.status === "APPROVED" && request.status !== "APPROVED") {
    const approved = await prisma.$transaction(async (tx) => {
      const updated = await tx.holidayRequest.update({
        where: { id: requestId },
        data: {
          status: "APPROVED",
          ...(data.date ? { date: new Date(data.date) } : {}),
          ...(data.reason !== undefined ? { reason: data.reason } : {}),
        },
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
      });

      await tx.shift.updateMany({
        where: {
          userId: request.userId,
          date: effectiveDate,
          status: { not: "AVAILABLE" },
          timeEntries: { none: {} },
        },
        data: { status: "AVAILABLE", userId: null, crossStoreStatus: "NONE", requestedById: null },
      });

      return { ...updated, workedShifts: await workedShiftsOn(tx, request.userId, effectiveDate) };
    });
    if (notify) {
      await notifyDecision(request.userId, requestId, [approved.date], "APPROVED");
      await notifyOtherStores(request.userId, [approved.date]);
    }
    return approved;
  }

  const updated = await prisma.holidayRequest.update({
    where: { id: requestId },
    data: {
      ...(data.date ? { date: new Date(data.date) } : {}),
      ...(data.reason !== undefined ? { reason: data.reason } : {}),
      ...(data.status ? { status: data.status } : {}),
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true } },
    },
  });
  if (notify && data.status === "REJECTED" && request.status !== "REJECTED") {
    await notifyDecision(request.userId, requestId, [updated.date], "REJECTED", data.declineReason);
  }
  return updated;
}

// "Mon 8 Feb", or "Mon 8 Feb to Wed 17 Feb" for several days
function datesText(dates: Date[]) {
  const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
  return sorted.length === 1 ? dayText(sorted[0]) : `${dayText(sorted[0])} to ${dayText(sorted[sorted.length - 1])}`;
}

// Decides every day of one person's booking together, so they get one message rather than one a day.
// `anyStatus`: managers can also change a decision already made; assistant managers only decide pending ones.
export async function decideBooking(ids: string[], status: "APPROVED" | "REJECTED", reason: string | undefined, anyStatus: boolean) {
  const requests = await prisma.holidayRequest.findMany({ where: { id: { in: ids } }, orderBy: { date: "asc" } });
  if (requests.length !== new Set(ids).size) throw new NotFoundError("Holiday request");
  const userId = requests[0].userId;
  if (requests.some((r) => r.userId !== userId)) throw new AppError(400, "Decide one person's holiday at a time");
  if (!anyStatus && requests.some((r) => r.status !== "PENDING")) throw new AppError(400, "This holiday has already been decided");

  const changing = requests.filter((r) => r.status !== status);
  const done: typeof requests = [];
  let workedShifts = 0;
  try {
    for (const r of changing) {
      const result = await updateHoliday(r.id, { status, declineReason: reason }, false);
      workedShifts += "workedShifts" in result ? (result.workedShifts as number) : 0;
      done.push(r);
    }
  } finally {
    // If a day fails part way, they still hear about the ones that went through
    if (done.length) {
      const dates = done.map((r) => r.date);
      await notifyDecision(userId, done[0].id, dates, status, reason);
      if (status === "APPROVED") await notifyOtherStores(userId, dates);
    }
  }
  return { count: done.length, workedShifts };
}

// Tells the managers of other stores someone also works at, since their rotas may be affected
async function notifyOtherStores(userId: string, dates: Date[]) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { firstName: true, lastName: true, businessId: true, workStores: { select: { locationId: true } } },
  });
  if (!user?.workStores.length) return;
  const managers = await prisma.user.findMany({
    where: { businessId: user.businessId, active: true, role: "MANAGER", locationId: { in: user.workStores.map((w) => w.locationId) } },
    select: { id: true },
  });
  if (!managers.length) return;
  await prisma.notification.createMany({
    data: managers.map((m) => ({
      userId: m.id,
      title: "Holiday booked",
      body: `${user.firstName} ${user.lastName} is on holiday ${dates.length > 1 ? "" : "on "}${datesText(dates)}.`,
      data: { type: "HOLIDAY_NOTICE" },
    })),
  });
}

// Tells the employee when their leave is approved or rejected from the edit form
async function notifyDecision(userId: string, requestId: string, dates: Date[], status: "APPROVED" | "REJECTED", reason?: string) {
  const approved = status === "APPROVED";
  const notification = {
    userId,
    title: approved ? "Holiday approved" : "Holiday declined",
    body: `Your ${dates.length > 1 ? `${dates.length} days off, ${datesText(dates)},` : `day off on ${datesText(dates)}`} ${approved ? (dates.length > 1 ? "are approved" : "is approved") : dates.length > 1 ? "were declined" : "was declined"}.${reason ? ` Reason: ${reason}` : ""}`,
    data: { type: approved ? "HOLIDAY_APPROVED" : "HOLIDAY_REJECTED", holidayRequestId: requestId },
  };
  await prisma.notification.create({ data: notification });
  sendPush([notification]);
}

export async function deleteHoliday(requestId: string) {
  const request = await prisma.holidayRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new NotFoundError("Holiday request");

  await prisma.holidayRequest.delete({ where: { id: requestId } });
}

// People based at these stores (and every employee, when staff are shared across sites)
const homeOrShared = (locationIds: string[] | null | undefined, sharedStaff: boolean) =>
  !locationIds ? {} : sharedStaff ? { OR: [{ locationId: { in: locationIds } }, { role: "EMPLOYEE" as const }] } : { locationId: { in: locationIds } };

export async function listHolidayRequests(businessId: string, status?: string, locationIds?: string[] | null, sharedStaff = false) {
  return prisma.holidayRequest.findMany({
    where: {
      user: { businessId, ...homeOrShared(locationIds, sharedStaff) },
      ...(status ? { status: status as any } : {}),
    },
    include: {
      user: {
        select: { id: true, firstName: true, lastName: true, email: true, role: true, businessId: true, isAssistantManager: true, locationId: true },
      },
      shift: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getApprovedHolidays(userId: string, from?: string, to?: string) {
  return prisma.holidayRequest.findMany({
    where: {
      userId,
      status: "APPROVED",
      ...(from || to
        ? {
            date: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    },
    orderBy: { date: "asc" },
  });
}

export async function getBusinessHolidays(businessId: string, from?: string, to?: string, locationIds?: string[] | null, sharedStaff = false) {
  return prisma.holidayRequest.findMany({
    where: {
      user: { businessId, ...homeOrShared(locationIds, sharedStaff) },
      status: { in: ["PENDING", "APPROVED"] },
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
      user: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: { date: "asc" },
  });
}

export async function getMyHolidayRequests(userId: string) {
  return prisma.holidayRequest.findMany({
    where: { userId },
    include: { shift: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function getRequestOwnerId(requestId: string) {
  const request = await prisma.holidayRequest.findUnique({ where: { id: requestId }, select: { userId: true } });
  if (!request) throw new NotFoundError("Holiday request");
  return request.userId;
}
