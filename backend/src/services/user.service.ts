import { Prisma } from "@prisma/client";
import crypto from "crypto";
import { Role } from "@prisma/client";
import prisma from "../lib/db.js";
import { assertEmailFree } from "../lib/email.js";
import { notFinished, ukNow } from "../lib/ukTime.js";
import { teamAtStores } from "../lib/storeScope.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "../lib/errors.js";
import { deleteBusiness } from "./business.service.js";
import { findStoreManagerIds } from "./recipients.service.js";
import { sendPush } from "./push.service.js";
import { term } from "../lib/terms.js";

interface CreateUserInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role: "SYSTEM_ADMIN" | "OWNER" | "MANAGER" | "EMPLOYEE";
  businessId?: string;
  locationId?: string;
  categoryId?: string;
}

// The system admin sets up owners (and other admins); the owner adds store managers; anyone who manages staff adds employees
export async function createUser(input: CreateUserInput, creatorRole: Role, creatorBusinessId: string | null) {
  if (input.role === "OWNER" && creatorRole !== "SYSTEM_ADMIN") {
    throw new ForbiddenError("Only system admins can create owners");
  }
  if (input.role === "MANAGER" && creatorRole !== "OWNER" && creatorRole !== "SYSTEM_ADMIN") {
    throw new ForbiddenError(`Only the owner can add ${term.store} managers`);
  }
  // Another system admin: no business or store
  const isAdmin = input.role === "SYSTEM_ADMIN";
  if (isAdmin && creatorRole !== "SYSTEM_ADMIN") {
    throw new ForbiddenError("Only system admins can add admins");
  }

  const businessId = isAdmin ? null : creatorRole === "SYSTEM_ADMIN" ? input.businessId : creatorBusinessId;
  if (!businessId && !isAdmin) {
    throw new AppError(400, "Business ID is required");
  }
  // The system admin picks the business, so what a manager's own store settles is checked here
  if (creatorRole === "SYSTEM_ADMIN" && businessId) {
    const business = await prisma.business.findUnique({ where: { id: businessId }, select: { sharedStaff: true } });
    if (!business) throw new NotFoundError("Business");
    if (input.role === "EMPLOYEE" && business.sharedStaff) input = { ...input, locationId: undefined };
    else if ((input.role === "MANAGER" || input.role === "EMPLOYEE") && !input.locationId) throw new AppError(400, `Choose their ${term.store}`);
  }
  if (businessId) await assertBelongsToBusiness(businessId, input.locationId, input.categoryId);
  if (input.role === "MANAGER") await assertStoreHasNoManager(input.locationId);

  await assertEmailFree(input.email);

  const passwordHash = await hashPassword(input.password);

  return prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      role: input.role,
      businessId,
      locationId: isAdmin ? null : input.locationId || null,
      categoryId: isAdmin ? null : input.categoryId || null,
    },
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
      categoryId: true,
      category: { select: { id: true, name: true, color: true } },
      alsoRoles: { select: { categoryId: true } },
      active: true,
      createdAt: true,
    },
  });
}

export async function listUsers(businessId: string | null, roles?: Role[], locationIds?: string[] | null, sharedStaff = false) {
  return prisma.user.findMany({
    where: {
      ...(businessId ? { businessId } : {}),
      ...(roles?.length ? { role: { in: roles } } : {}),
      // Staff based at these stores or who also work at them
      // (and every employee, when staff are shared across sites)
      ...teamAtStores(locationIds ?? null, sharedStaff),
    },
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
      categoryId: true,
      category: { select: { id: true, name: true, color: true } },
      alsoRoles: { select: { categoryId: true } },
      active: true,
      phone: true,
      createdAt: true,
      storeAccess: { select: { locationId: true, canEdit: true } },
      workStores: { select: { locationId: true } },
    },
    orderBy: { firstName: "asc" },
  });
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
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
      categoryId: true,
      category: { select: { id: true, name: true, color: true } },
      alsoRoles: { select: { categoryId: true } },
      active: true,
      createdAt: true,
    },
  });
  if (!user) throw new NotFoundError("User");
  return user;
}

export async function updateUser(
  id: string,
  data: {
    firstName?: string;
    lastName?: string;
    email?: string;
    locationId?: string | null;
    categoryId?: string | null;
    isAssistantManager?: boolean;
    role?: "MANAGER" | "EMPLOYEE";
    storeAccess?: { locationId: string; canEdit: boolean }[];
    workStoreIds?: string[];
  },
) {
  const target = await prisma.user.findUnique({
    where: { id },
    select: { role: true, businessId: true, locationId: true },
  });
  if (!target) throw new NotFoundError("User");
  if (data.role && target.role !== "EMPLOYEE" && target.role !== "MANAGER") {
    throw new AppError(400, `Only staff can be made ${term.store} managers or employees`);
  }

  if (data.email) await assertEmailFree(data.email, id);

  const role = data.role ?? target.role;
  const locationId = data.locationId !== undefined ? data.locationId : target.locationId;
  const storeIds = [...(data.storeAccess?.map((a) => a.locationId) ?? []), ...(data.workStoreIds ?? [])];
  await assertBelongsToBusiness(target.businessId!, locationId, data.categoryId, storeIds);
  if (data.isAssistantManager && role !== "EMPLOYEE") {
    throw new AppError(400, "Only employees can be made assistant managers");
  }
  if (data.storeAccess?.length && role !== "MANAGER") {
    throw new AppError(400, `Only ${term.store} managers can be given access to other ${term.stores}`);
  }
  if (role === "MANAGER" && (data.role || data.locationId !== undefined)) {
    if (!locationId) throw new AppError(400, `${term.AStore} manager needs ${term.aStore}`);
    await assertStoreHasNoManager(locationId, id);
  }

  const { storeAccess, workStoreIds, ...fields } = data;
  return prisma.$transaction(async (tx) => {
    if (role !== "MANAGER" || storeAccess) {
      await tx.storeAccess.deleteMany({ where: { userId: id } });
    }
    if (role === "MANAGER" && storeAccess?.length) {
      await tx.storeAccess.createMany({
        data: storeAccess.filter((a) => a.locationId !== locationId).map((a) => ({ userId: id, ...a })),
      });
    }
    if (workStoreIds) {
      await tx.userWorkStore.deleteMany({ where: { userId: id } });
      const others = [...new Set(workStoreIds)].filter((s) => s !== locationId);
      if (others.length) await tx.userWorkStore.createMany({ data: others.map((locationId) => ({ userId: id, locationId })) });
    } else if (data.locationId !== undefined && locationId) {
      // Their new home store is no longer an "also works at" store
      await tx.userWorkStore.deleteMany({ where: { userId: id, locationId } });
    }
    // Their new main role is no longer one they can "also" do
    if (fields.categoryId) await tx.userAlsoRole.deleteMany({ where: { userId: id, categoryId: fields.categoryId } });
    return tx.user.update({
      where: { id },
      // Store managers aren't also assistant managers
      data: { ...fields, ...(role === "MANAGER" ? { isAssistantManager: false } : {}) },
      select: userSelect,
    });
  });
}

const userSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  isAssistantManager: true,
  businessId: true,
  locationId: true,
  location: { select: { id: true, name: true } },
  categoryId: true,
  category: { select: { id: true, name: true, color: true } },
      alsoRoles: { select: { categoryId: true } },
  active: true,
  storeAccess: { select: { locationId: true, canEdit: true } },
      workStores: { select: { locationId: true } },
} as const;

// Each store has one store manager
async function assertStoreHasNoManager(locationId: string | null | undefined, exceptUserId?: string) {
  if (!locationId) return;
  const existing = await prisma.user.findFirst({
    where: { role: "MANAGER", locationId, active: true, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) },
    select: { firstName: true, lastName: true, location: { select: { name: true } } },
  });
  if (existing) {
    throw new AppError(400, `${existing.location?.name} already has ${term.aStore} manager (${existing.firstName} ${existing.lastName})`);
  }
}

// Stops ids from another business being attached to someone
async function assertBelongsToBusiness(businessId: string, locationId?: string | null, categoryId?: string | null, storeIds?: string[]) {
  const locationIds = [...(locationId ? [locationId] : []), ...(storeIds ?? [])];
  if (locationIds.length) {
    const count = await prisma.location.count({ where: { businessId, id: { in: locationIds } } });
    if (count !== new Set(locationIds).size) throw new AppError(400, `Unknown ${term.store}`);
  }
  if (categoryId && !(await prisma.category.count({ where: { businessId, id: categoryId } }))) {
    throw new AppError(400, "That role no longer exists");
  }
}

// Someone who's left can't work the shifts they still have, so those open up for others. Shifts they've
// clocked in for, and past ones, stay theirs.
export async function disableUser(id: string) {
  return prisma.$transaction(async (tx) => {
    const coming = await tx.shift.findMany({
      where: { userId: id, date: { gte: ukNow().start }, status: { not: "AVAILABLE" }, timeEntries: { none: {} } },
      select: { id: true, date: true, startTime: true, endTime: true },
    });
    const { count } = await tx.shift.updateMany({
      where: { id: { in: coming.filter((s) => notFinished(s)).map((s) => s.id) } },
      data: { userId: null, status: "AVAILABLE", crossStoreStatus: "NONE", requestedById: null },
    });
    const user = await tx.user.update({ where: { id }, data: { active: false }, select: { id: true, active: true } });
    return { ...user, openedShifts: count };
  });
}

export async function enableUser(id: string) {
  return prisma.user.update({
    where: { id },
    data: { active: true },
    select: { id: true, active: true },
  });
}

export async function deleteUser(id: string, callerRole: Role) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new NotFoundError("User");
  if (callerRole !== "SYSTEM_ADMIN") {
    throw new ForbiddenError("Only system admins can delete users");
  }
  if (user.role === "SYSTEM_ADMIN") {
    throw new ForbiddenError("Cannot delete a system admin");
  }

  await prisma.$transaction((tx) => removeUser(tx, id));
}

// Everything that's theirs goes (photo, availability, pay rates and clocked hours with them); their
// shifts stay on the rota as open shifts
async function removeUser(tx: Prisma.TransactionClient, id: string) {
  await tx.notification.deleteMany({ where: { userId: id } });
  await tx.pushToken.deleteMany({ where: { userId: id } });
  await tx.appDevice.deleteMany({ where: { userId: id } });
  await tx.auditLog.deleteMany({ where: { userId: id } });
  await tx.session.deleteMany({ where: { userId: id } });
  await tx.swapRequest.deleteMany({ where: { OR: [{ requesterId: id }, { acceptorId: id }] } });
  await tx.holidayRequest.deleteMany({ where: { userId: id } });
  await tx.shift.updateMany({
    where: { userId: id },
    data: { userId: null, status: "AVAILABLE", crossStoreStatus: "NONE", requestedById: null },
  });
  // Requests they made for other staff stay pending, but nobody is left to tell about the decision
  await tx.shift.updateMany({ where: { requestedById: id }, data: { requestedById: null } });
  await tx.user.delete({ where: { id } });
}

// What deleting their own account would do. A business's only owner takes the business with them,
// as nobody would be left to run it. System admins can't delete theirs.
export async function accountDeletionInfo(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, businessId: true, business: { select: { name: true } } },
  });
  if (!user) throw new NotFoundError("User");
  if (user.role === "SYSTEM_ADMIN") return { allowed: false, closesBusiness: false, businessName: null, otherPeople: 0 };
  const businessId = user.businessId;
  const closesBusiness =
    user.role === "OWNER" && !!businessId && (await prisma.user.count({ where: { businessId, role: "OWNER", id: { not: userId } } })) === 0;
  const otherPeople = closesBusiness ? await prisma.user.count({ where: { businessId: businessId!, id: { not: userId } } }) : 0;
  return { allowed: true, closesBusiness, businessName: user.business?.name ?? null, otherPeople };
}

// Someone deleting their own account, after typing their password. Their store's managers are told
// their upcoming shifts are open again. A business's only owner must also type the business's name,
// and the whole business goes.
export async function deleteOwnAccount(userId: string, impersonatorId: string | undefined, password: string, businessName?: string) {
  if (impersonatorId) throw new ForbiddenError("You can't delete someone's account while signed in as them");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, businessId: true, locationId: true, firstName: true, lastName: true, passwordHash: true },
  });
  if (!user) throw new NotFoundError("User");
  if (user.role === "SYSTEM_ADMIN") throw new ForbiddenError("System admin accounts can't be deleted from the app");
  // Not a 401: that would look like their sign-in had run out
  if (!(await verifyPassword(password, user.passwordHash))) throw new AppError(400, "That password isn't right");

  if ((await accountDeletionInfo(userId)).closesBusiness) {
    if (!businessName?.trim()) throw new AppError(400, "Type the business's name to confirm");
    await deleteBusiness(user.businessId!, businessName);
    return { closedBusiness: true };
  }

  const upcoming = await prisma.shift.count({ where: { userId, date: { gte: ukNow().start } } });
  const managerIds = user.businessId ? await findStoreManagerIds(user.businessId, user.locationId, userId) : [];
  await prisma.$transaction(async (tx) => {
    // Two owners deleting at once mustn't leave the business with none
    if (user.role === "OWNER") {
      const owners = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE "businessId" = ${user.businessId} AND role = 'OWNER' FOR UPDATE`;
      if (!owners.some((o) => o.id !== userId)) throw new ConflictError("You're now the only owner. Reload the page and try again.");
    }
    await removeUser(tx, userId);
  });

  if (managerIds.length) {
    const name = `${user.firstName} ${user.lastName}`;
    const notifications = managerIds.map((id) => ({
      userId: id,
      title: "Account deleted",
      body: upcoming
        ? `${name} deleted their account. Their ${upcoming === 1 ? "upcoming shift is" : `${upcoming} upcoming shifts are`} open again, for someone else to pick up.`
        : `${name} deleted their account. They had no upcoming shifts.`,
      data: { type: "STAFF_LEFT" },
    }));
    await prisma.notification.createMany({ data: notifications });
    sendPush(notifications);
  }
  return { closedBusiness: false };
}

// Ends every sign-in straight away: their saved sign-ins go, and any device still holding a token
// from before now is turned away on its next request (including an admin signed in as them).
// Phones with the iOS app are signed out too, and stop getting their notifications.
export async function signOutEverywhere(id: string) {
  const [{ count }] = await prisma.$transaction([
    prisma.session.deleteMany({ where: { userId: id } }),
    prisma.appDevice.deleteMany({ where: { userId: id } }),
    prisma.user.update({ where: { id }, data: { signedOutAt: new Date() } }),
  ]);
  return { sessions: count };
}

export async function resetPassword(id: string, newPassword: string) {
  const passwordHash = await hashPassword(newPassword);
  // Anyone signed in with the old password is signed out, phones with the iOS app included
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { userId: id } }),
    prisma.appDevice.deleteMany({ where: { userId: id } }),
    prisma.user.update({ where: { id }, data: { passwordHash, signedOutAt: new Date() } }),
  ]);
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new NotFoundError("User");

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) throw new UnauthorizedError("Current password is incorrect");

  const passwordHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  });
}

interface NavLayout {
  order: string[];
  hidden: string[];
  groups?: { id: string; label: string; items: string[] }[];
}

// Each page once, in one category
function tidyNavLayout({ order, hidden, groups }: NavLayout) {
  const placed = new Set<string>();
  const once = (to: string) => !placed.has(to) && !!placed.add(to);
  return {
    order: [...new Set(order)],
    hidden: [...new Set(hidden)],
    ...(groups ? { groups: groups.filter((g, i) => groups.findIndex((x) => x.id === g.id) === i).map((g) => ({ ...g, items: g.items.filter(once) })) } : {}),
  };
}

// Someone changing their own name, phone number or which phone alerts they get
export async function updateProfile(
  userId: string,
  data: { firstName?: string; lastName?: string; phone?: string | null; mutedAlerts?: string[]; navLayout?: NavLayout | null },
) {
  const { navLayout, ...rest } = data;
  return prisma.user.update({
    where: { id: userId },
    data: {
      ...rest,
      ...(navLayout !== undefined ? { navLayout: navLayout === null ? Prisma.DbNull : tidyNavLayout(navLayout) } : {}),
      ...(data.phone !== undefined ? { phone: data.phone?.trim() || null } : {}),
      ...(data.mutedAlerts ? { mutedAlerts: [...new Set(data.mutedAlerts)] } : {}),
    },
    select: { id: true, firstName: true, lastName: true, phone: true, mutedAlerts: true, navLayout: true },
  });
}

// Turns on (or replaces) the secret link calendar apps use to subscribe to their shifts.
// A new link stops the old one working, e.g. if it was shared by mistake.
export async function resetCalendarToken(userId: string) {
  const calendarToken = crypto.randomBytes(24).toString("base64url");
  await prisma.user.update({ where: { id: userId }, data: { calendarToken } });
  return calendarToken;
}

export async function clearCalendarToken(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { calendarToken: null } });
}
