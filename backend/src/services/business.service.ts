import prisma from "../lib/db.js";
import { hashPassword } from "../lib/password.js";
import { AppError, ConflictError, NotFoundError } from "../lib/errors.js";

export async function listBusinesses() {
  return prisma.business.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      createdAt: true,
      locations: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      users: {
        where: { role: "OWNER" },
        select: { id: true, firstName: true, lastName: true, email: true, active: true },
      },
      _count: { select: { users: true } },
    },
  });
}

// A new business always starts with an owner, who then sets up stores and staff
export async function createBusiness(data: {
  name: string;
  owner: { email: string; password: string; firstName: string; lastName: string };
}) {
  if (await prisma.user.findUnique({ where: { email: data.owner.email } })) {
    throw new ConflictError("Someone already uses that email");
  }
  const passwordHash = await hashPassword(data.owner.password);
  return prisma.business.create({
    data: {
      name: data.name,
      users: {
        create: {
          email: data.owner.email,
          passwordHash,
          firstName: data.owner.firstName,
          lastName: data.owner.lastName,
          role: "OWNER",
        },
      },
    },
    select: { id: true, name: true },
  });
}

// Permanently deletes a business and everything in it: its people, stores, rotas, shifts, holidays,
// swaps, notifications, categories, templates and activity log. The name must be typed again to confirm.
export async function deleteBusiness(businessId: string, confirmName: string) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { name: true, _count: { select: { users: true, locations: true, rotas: true } } },
  });
  if (!business) throw new NotFoundError("Business");
  if (confirmName.trim() !== business.name.trim()) {
    throw new AppError(400, "The name you typed doesn't match the business name");
  }

  const ofBusiness = { businessId };
  const peopleOfBusiness = { user: ofBusiness };
  const shiftsOfBusiness = { shift: { rota: ofBusiness } };
  // One transaction, in an order that never leaves a row pointing at something already deleted
  await prisma.$transaction([
    prisma.swapRequest.deleteMany({ where: { OR: [{ requester: ofBusiness }, { acceptor: ofBusiness }, shiftsOfBusiness] } }),
    prisma.holidayRequest.deleteMany({ where: { OR: [peopleOfBusiness, shiftsOfBusiness] } }),
    prisma.notification.deleteMany({ where: peopleOfBusiness }),
    prisma.pushToken.deleteMany({ where: peopleOfBusiness }),
    prisma.auditLog.deleteMany({ where: peopleOfBusiness }),
    prisma.session.deleteMany({ where: peopleOfBusiness }),
    prisma.storeAccess.deleteMany({ where: { OR: [peopleOfBusiness, { location: ofBusiness }] } }),
    prisma.userWorkStore.deleteMany({ where: { OR: [peopleOfBusiness, { location: ofBusiness }] } }),
    prisma.shift.deleteMany({ where: { rota: ofBusiness } }),
    // Shouldn't exist, but a shift elsewhere must not stop its person being deleted
    prisma.shift.updateMany({ where: peopleOfBusiness, data: { userId: null, status: "AVAILABLE" } }),
    prisma.rota.deleteMany({ where: ofBusiness }),
    prisma.user.deleteMany({ where: ofBusiness }),
    prisma.shiftTemplate.deleteMany({ where: ofBusiness }),
    prisma.category.deleteMany({ where: ofBusiness }),
    prisma.location.deleteMany({ where: ofBusiness }),
    prisma.business.delete({ where: { id: businessId } }),
  ]);

  return {
    name: business.name,
    people: business._count.users,
    stores: business._count.locations,
    rotas: business._count.rotas,
  };
}

const ACTIVITY_LIMIT = 200;

async function assertBusinessExists(businessId: string) {
  if (!(await prisma.business.findUnique({ where: { id: businessId }, select: { id: true } }))) {
    throw new NotFoundError("Business");
  }
}

// The business's activity log (what its managers see as Recent Activity), newest first
export async function listActivity(businessId: string) {
  await assertBusinessExists(businessId);
  const where = { user: { businessId } };
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "desc" },
      take: ACTIVITY_LIMIT,
    }),
  ]);
  return { total, items };
}

// Deletes the chosen entries, or the whole log when no ids are given. Only ever touches this business's entries.
export async function deleteActivity(businessId: string, ids?: string[]) {
  await assertBusinessExists(businessId);
  const { count } = await prisma.auditLog.deleteMany({
    where: { user: { businessId }, ...(ids ? { id: { in: ids } } : {}) },
  });
  return { deleted: count };
}
