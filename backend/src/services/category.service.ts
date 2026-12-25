import prisma from "../lib/db.js";
import { AppError, ConflictError, NotFoundError } from "../lib/errors.js";

// Roles people do (Kitchen, Till, Supervisor). They're called categories in the database, from when they
// were only colours. Every part is optional: people needn't have one, and a role without daily numbers
// just colours their shifts.

const include = {
  needs: { select: { locationId: true, days: true } },
  _count: { select: { users: { where: { deletedAt: null } } } },
} as const;

async function assertNameFree(businessId: string, name: string, exceptId?: string) {
  const taken = await prisma.category.findFirst({
    where: { businessId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (taken) throw new ConflictError("There's already a role with this name");
}

export async function createCategory(businessId: string, name: string, color: string) {
  await assertNameFree(businessId, name);
  return prisma.category.create({ data: { name, color, businessId }, include });
}

export async function listCategories(businessId: string) {
  return prisma.category.findMany({ where: { businessId }, orderBy: [{ createdAt: "asc" }, { name: "asc" }], include });
}

export async function assertInBusiness(id: string, businessId: string) {
  if (!(await prisma.category.count({ where: { id, businessId } }))) throw new NotFoundError("Role");
}

// Whether people or daily numbers at stores other than these use the role
export async function usedElsewhere(id: string, storeIds: string[]) {
  const [people, needs] = await Promise.all([
    prisma.user.count({
      where: { locationId: { not: null, notIn: storeIds }, OR: [{ categoryId: id }, { alsoRoles: { some: { categoryId: id } } }] },
    }),
    prisma.roleNeed.count({ where: { categoryId: id, locationId: { notIn: storeIds } } }),
  ]);
  return people + needs > 0;
}

export async function updateCategory(id: string, businessId: string, data: { name?: string; color?: string }) {
  if (data.name) await assertNameFree(businessId, data.name, id);
  return prisma.category.update({ where: { id }, data, include });
}

// People and shifts that had it simply have no role
export async function deleteCategory(id: string) {
  await prisma.$transaction([
    prisma.user.updateMany({ where: { categoryId: id }, data: { categoryId: null } }),
    prisma.category.delete({ where: { id } }),
  ]);
}

// How many of the role a store wants each day, Monday first; null (or all noughts) for no numbers
export async function setNeeds(categoryId: string, locationId: string, days: number[] | null) {
  if (!days || days.every((n) => n === 0)) {
    await prisma.roleNeed.deleteMany({ where: { categoryId, locationId } });
  } else {
    await prisma.roleNeed.upsert({
      where: { locationId_categoryId: { locationId, categoryId } },
      create: { locationId, categoryId, days },
      update: { days },
    });
  }
  return prisma.category.findUniqueOrThrow({ where: { id: categoryId }, include });
}

// Someone's main role (or none) and any others they can cover
export async function setPersonRoles(userId: string, businessId: string, categoryId: string | null, alsoIds: string[]) {
  const also = [...new Set(alsoIds)].filter((id) => id !== categoryId);
  const ids = [...also, ...(categoryId ? [categoryId] : [])];
  if ((await prisma.category.count({ where: { businessId, id: { in: ids } } })) !== ids.length) {
    throw new AppError(400, "One of those roles has been deleted. Reload the page and try again.");
  }
  return prisma.$transaction(async (tx) => {
    await tx.userAlsoRole.deleteMany({ where: { userId } });
    if (also.length) await tx.userAlsoRole.createMany({ data: also.map((id) => ({ userId, categoryId: id })) });
    return tx.user.update({
      where: { id: userId },
      data: { categoryId },
      select: { id: true, categoryId: true, category: { select: { id: true, name: true, color: true } }, alsoRoles: { select: { categoryId: true } } },
    });
  });
}

// The ones that are really this business's roles, so a shift can't be given another business's (or one
// deleted while the rota was open)
export async function knownRoleIds(businessId: string, ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return new Set<string>();
  const found = await prisma.category.findMany({ where: { businessId, id: { in: wanted } }, select: { id: true } });
  return new Set(found.map((c) => c.id));
}
