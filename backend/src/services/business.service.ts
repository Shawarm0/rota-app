import { withNeeded } from "../lib/features.js";
import { Prisma } from "@prisma/client";
import prisma from "../lib/db.js";
import { assertEmailFree } from "../lib/email.js";
import { hashPassword } from "../lib/password.js";
import { BILLING, billingOf } from "../lib/billing.js";
import { AppError, ConflictError, NotFoundError } from "../lib/errors.js";

// Sign-ins last 7 days and each use pushes the end back, so the latest end minus 7 days is when it was last used
const SESSION_DAYS = 7;

export async function listBusinesses() {
  const businesses = await prisma.business.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      createdAt: true,
      locations: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      ...BILLING,
      users: {
        where: { role: "OWNER", deletedAt: null },
        select: { id: true, firstName: true, lastName: true, email: true, active: true },
      },
      _count: { select: { users: { where: { deletedAt: null } } } },
    },
  });
  const ids = businesses.map((b) => b.id);
  const [disabled, sessions] = await Promise.all([
    prisma.user.groupBy({ by: ["businessId"], where: { businessId: { in: ids }, active: false }, _count: { _all: true } }),
    Promise.all(
      ids.map((businessId) =>
        prisma.session.findFirst({ where: { user: { businessId } }, orderBy: { expiresAt: "desc" }, select: { expiresAt: true } }),
      ),
    ),
  ]);
  return businesses.map(({ plan, trialEndsOn, closeAfterTrial, paidUntil, customPricePence, ...b }, i) => {
    const last = sessions[i]?.expiresAt;
    const billing = billingOf({ plan, trialEndsOn, closeAfterTrial, paidUntil, customPricePence, pausedAt: b.pausedAt });
    return {
      ...b,
      plan: plan?.name ?? null,
      billing: billing.status,
      trialEndsOn: billing.trialEndsOn,
      paidUntil: billing.paidUntil,
      disabledCount: disabled.find((d) => d.businessId === b.id)?._count._all ?? 0,
      // When anyone in the business last used the app, or null if no one is signed in
      lastActiveAt: last ? new Date(Math.min(Date.now(), last.getTime() - SESSION_DAYS * 86400000)).toISOString() : null,
    };
  });
}

export async function renameBusiness(id: string, name: string) {
  await assertBusinessExists(id);
  return prisma.business.update({ where: { id }, data: { name: name.trim() }, select: { id: true, name: true } });
}

// A new business always starts with an owner, who then sets up stores and staff
export async function createBusiness(data: {
  name: string;
  owner: { email: string; password: string; firstName: string; lastName: string };
  features?: string[];
  planId?: string | null;
  trialEndsOn?: string | null;
  closeAfterTrial?: boolean;
}) {
  await assertEmailFree(data.owner.email);
  const plan = data.planId ? await prisma.plan.findUnique({ where: { id: data.planId } }) : null;
  if (data.planId && !plan) throw new NotFoundError("Plan");
  const passwordHash = await hashPassword(data.owner.password);
  return prisma.business.create({
    data: {
      name: data.name,
      features: plan ? plan.features : withNeeded(data.features ?? []),
      ...(plan && { planId: plan.id, trialEndsOn: data.trialEndsOn ? new Date(data.trialEndsOn) : null, closeAfterTrial: !!data.trialEndsOn && !!data.closeAfterTrial }),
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
// swaps, notifications, roles, templates and activity log. The name must be typed again to confirm.
export async function deleteBusiness(businessId: string, confirmName: string) {
  const ofBusiness = { businessId };
  const peopleOfBusiness = { user: ofBusiness };
  try {
    return await prisma.$transaction(
      async (tx) => {
        // Locking the business, its people, stores and rotas first makes anything being added to them meanwhile
        // wait and then fail, rather than slip in mid-delete (or outlive the business with no business of its own)
        const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Business" WHERE id = ${businessId} FOR UPDATE`;
        if (!locked.length) throw new NotFoundError("Business");
        await tx.$queryRaw`SELECT id FROM "User" WHERE "businessId" = ${businessId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Location" WHERE "businessId" = ${businessId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Rota" WHERE "businessId" = ${businessId} FOR UPDATE`;

        const business = await tx.business.findUniqueOrThrow({
          // Usually already in the bin
          where: { id: businessId, deletedAt: undefined },
          select: { name: true, _count: { select: { users: true, locations: true, rotas: true } } },
        });
        if (normaliseName(confirmName) !== normaliseName(business.name)) {
          throw new AppError(400, "The name you typed doesn't match the business name");
        }
        // System admins can't be deleted, so neither can a business one belongs to
        if (await tx.user.count({ where: { ...ofBusiness, role: "SYSTEM_ADMIN" } })) {
          throw new ConflictError("A system admin account belongs to this business, so it can't be deleted");
        }

        // In an order that never leaves a row pointing at something already deleted
        await tx.swapRequest.deleteMany({ where: { OR: [{ requester: ofBusiness }, { shift: { rota: ofBusiness } }] } });
        // Shouldn't exist, but a swap elsewhere only loses its acceptor: an accepted one waits for someone else again
        await tx.swapRequest.updateMany({ where: { acceptor: ofBusiness, status: "ACCEPTED" }, data: { acceptorId: null, status: "PENDING" } });
        await tx.swapRequest.updateMany({ where: { acceptor: ofBusiness }, data: { acceptorId: null } });
        // Anyone else's holiday on one of this business's shifts keeps the holiday and just loses the shift link
        await tx.holidayRequest.deleteMany({ where: peopleOfBusiness });
        await tx.notification.deleteMany({ where: peopleOfBusiness });
        await tx.pushToken.deleteMany({ where: peopleOfBusiness });
        await tx.appDevice.deleteMany({ where: peopleOfBusiness });
        await tx.auditLog.deleteMany({ where: peopleOfBusiness });
        await tx.session.deleteMany({ where: peopleOfBusiness });
        await tx.storeAccess.deleteMany({ where: { OR: [peopleOfBusiness, { location: ofBusiness }] } });
        await tx.userWorkStore.deleteMany({ where: { OR: [peopleOfBusiness, { location: ofBusiness }] } });
        await tx.shift.deleteMany({ where: { rota: ofBusiness } });
        // Shouldn't exist, but a shift elsewhere must not stop its person being deleted
        await tx.shift.updateMany({
          where: peopleOfBusiness,
          data: { userId: null, status: "AVAILABLE", crossStoreStatus: "NONE", requestedById: null },
        });
        await tx.rota.deleteMany({ where: ofBusiness });
        await tx.user.deleteMany({ where: ofBusiness });
        await tx.shiftTemplate.deleteMany({ where: ofBusiness });
        await tx.category.deleteMany({ where: ofBusiness });
        await tx.location.deleteMany({ where: ofBusiness });
        await tx.business.delete({ where: { id: businessId } });

        return {
          name: business.name,
          people: business._count.users,
          stores: business._count.locations,
          rotas: business._count.rotas,
        };
      },
      // A big business takes a while to clear, and the locks may have to wait for requests already under way
      { maxWait: 10_000, timeout: 60_000 },
    );
  } catch (err) {
    if (isConcurrentChange(err)) {
      throw new ConflictError("Something in this business changed while it was being deleted. Try again.");
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2028") {
      throw new AppError(503, "Deleting this business took too long, so nothing was deleted. Try again in a few minutes.");
    }
    throw err;
  }
}

// The name typed to confirm a deletion, compared the way it reads on screen (where runs of spaces show as one)
export function normaliseName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

// A row added meanwhile (foreign key), a write conflict, or a deadlock between the locks and another request
function isConcurrentChange(err: unknown) {
  // Prisma only gives a deadlock its own error code in raw queries. In any other it's an unknown error.
  if (err instanceof Prisma.PrismaClientUnknownRequestError) return err.message.includes("40P01");
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (err.code === "P2003" || err.code === "P2034") return true;
  return err.code === "P2010" && (err.meta as { code?: string } | undefined)?.code === "40P01";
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
