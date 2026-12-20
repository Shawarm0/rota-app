import { Request, RequestHandler } from "express";
import { Role } from "@prisma/client";
import prisma from "../lib/db.js";
import { ForbiddenError } from "../lib/errors.js";
import type { Store } from "../lib/storeScope.js";
import { term } from "../lib/terms.js";

// Assistant managers are employees with a flag, so they're authorised separately from roles
export type Permission = Role | "ASSISTANT_MANAGER";

export interface Access {
  role: Role;
  isAssistantManager: boolean;
  homeStore: Store | null;
  // Stores this person may change; null means every store
  editableStores: Store[] | null;
  // Stores whose team data this person may see; null means every store
  visibleStores: Store[] | null;
  // Stores whose calendar this person may look at; null means every store. A store-based assistant
  // manager also gets the stores they work at, one at a time and read-only.
  calendarStores: Store[] | null;
  // The business's staff work across every site (employees belong to no site)
  sharedStaff: boolean;
}

const accessCache = new WeakMap<Request, Promise<Access>>();

async function loadAccess(req: Request): Promise<Access> {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: {
      role: true,
      isAssistantManager: true,
      location: { select: { id: true, name: true } },
      storeAccess: { select: { canEdit: true, location: { select: { id: true, name: true } } } },
      workStores: { select: { location: { select: { id: true, name: true } } } },
      business: { select: { sharedStaff: true } },
    },
  });
  const sharedStaff = !!user?.business?.sharedStaff;
  const role = user?.role ?? req.user!.role;
  const homeStore = user?.location ?? null;
  const isAssistantManager = role === "EMPLOYEE" && Boolean(user?.isAssistantManager);

  if (role === "SYSTEM_ADMIN" || role === "OWNER") {
    return { role, isAssistantManager, homeStore, editableStores: null, visibleStores: null, calendarStores: null, sharedStaff };
  }
  if (role === "MANAGER") {
    // Store managers run their own store, and only see or edit other stores the owner has granted
    const home = homeStore ? [homeStore] : [];
    const extra = (user?.storeAccess ?? []).filter((a) => a.location.id !== homeStore?.id);
    const visibleStores = [...home, ...extra.map((a) => a.location)];
    return {
      role,
      isAssistantManager,
      homeStore,
      editableStores: [...home, ...extra.filter((a) => a.canEdit).map((a) => a.location)],
      visibleStores,
      calendarStores: visibleStores,
      sharedStaff,
    };
  }
  if (isAssistantManager) {
    // Store-based assistant managers only see and change their own store; without a store they cover all
    const stores = homeStore ? [homeStore] : null;
    const worksAt = (user?.workStores ?? []).map((w) => w.location).filter((s) => s.id !== homeStore?.id);
    return {
      role,
      isAssistantManager,
      homeStore,
      editableStores: stores,
      visibleStores: stores,
      calendarStores: homeStore ? [homeStore, ...worksAt] : null,
      sharedStaff,
    };
  }
  return { role, isAssistantManager, homeStore, editableStores: [], visibleStores: [], calendarStores: [], sharedStaff };
}

// Looked up once per request rather than stored in the token, so changes apply immediately
export function getAccess(req: Request) {
  let access = accessCache.get(req);
  if (!access) {
    access = loadAccess(req);
    accessCache.set(req, access);
  }
  return access;
}

export async function isAssistantManager(req: Request) {
  return (await getAccess(req)).isAssistantManager;
}

// Owner, store managers, admins and assistant managers
export async function canManageStaff(req: Request) {
  const access = await getAccess(req);
  return access.role !== "EMPLOYEE" || access.isAssistantManager;
}

export function canEditStoreName(access: Access, store: string | null) {
  if (access.editableStores === null) return true;
  return store !== null && access.editableStores.some((s) => s.name === store);
}

export function authorize(...permissions: Permission[]): RequestHandler {
  return (req, _res, next) => {
    const denied = new ForbiddenError("You do not have permission to perform this action");
    if (!req.user) return next(denied);
    // The owner can do anything a manager can (but not system-admin-only actions)
    if (permissions.includes(req.user.role) || (req.user.role === "OWNER" && permissions.includes("MANAGER"))) return next();
    if (!permissions.includes("ASSISTANT_MANAGER")) return next(denied);
    isAssistantManager(req)
      .then((allowed) => next(allowed ? undefined : denied))
      .catch(next);
  };
}

// Only shifts at stores this person may change
export async function assertCanEditStore(req: Request, store: string | null) {
  const access = await getAccess(req);
  if (!canEditStoreName(access, store)) {
    const names = access.editableStores?.map((s) => s.name).join(" or ");
    throw new ForbiddenError(names ? `You can only change shifts at ${names}` : `You can't change shifts at this ${term.store}`);
  }
}

// Only staff who are based at, or also work at, a store this person may change
export async function assertUserAtStore(req: Request, userId: string) {
  const access = await getAccess(req);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { locationId: true, businessId: true, role: true, workStores: { select: { locationId: true } } },
  });
  if (!user || (req.user!.role !== "SYSTEM_ADMIN" && user.businessId !== req.user!.businessId)) {
    throw new ForbiddenError("You can't manage this person");
  }
  if (access.editableStores === null) return;
  // Staff shared across sites can go on any site's rota
  if (access.sharedStaff && user.role === "EMPLOYEE") return;
  const stores = [user.locationId, ...user.workStores.map((w) => w.locationId)];
  if (!access.editableStores.some((s) => stores.includes(s.id))) {
    const names = access.editableStores.map((s) => s.name).join(" or ");
    throw new ForbiddenError(names ? `You can only manage staff at ${names}` : `You can't manage staff at this ${term.store}`);
  }
}

interface ManageTarget {
  id: string;
  role: Role;
  businessId: string | null;
  isAssistantManager: boolean;
  locationId: string | null;
}

// Who can manage whom: the owner manages everyone in the business, store managers manage the staff
// at their stores, and assistant managers manage regular employees at theirs. Nobody below the owner
// can act on themselves (e.g. approve their own leave).
export function canManageTarget(access: Access, actor: { userId: string; businessId: string | null }, target: ManageTarget) {
  if (access.role === "SYSTEM_ADMIN") return true;
  if (target.businessId !== actor.businessId || target.role === "SYSTEM_ADMIN") return false;
  if (access.role === "OWNER") return true;
  if (target.id === actor.userId || target.role !== "EMPLOYEE") return false;
  if (access.role === "EMPLOYEE" && (!access.isAssistantManager || target.isAssistantManager)) return false;
  // Shared staff belong to the whole business, so any manager (or assistant manager) looks after them
  if (access.sharedStaff && !target.isAssistantManager) return true;
  return access.editableStores === null || access.editableStores.some((s) => s.id === target.locationId);
}

export async function assertCanManageUser(req: Request, targetId: string) {
  const access = await getAccess(req);
  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: { id: true, role: true, businessId: true, isAssistantManager: true, locationId: true },
  });
  if (!target || !canManageTarget(access, req.user!, target)) {
    throw new ForbiddenError("You can't manage this person");
  }
}

// Store ids to filter team lists by, or null for every store
export async function getVisibleStoreIds(req: Request) {
  const access = await getAccess(req);
  return access.visibleStores?.map((s) => s.id) ?? null;
}

export async function getVisibleStores(req: Request) {
  return (await getAccess(req)).visibleStores;
}

// What someone may see of a staff member's category: the owner sees every store's names and colours,
// store managers only their own store's, assistant managers only the colours for their stores' staff.
// Everyone else (and anyone looking at another store's staff) sees no category.
export function categoryVisibility(access: Access, staffLocationId: string | null): "full" | "colour" | "none" {
  if (access.role === "OWNER" || access.role === "SYSTEM_ADMIN") return "full";
  // Shared staff: categories (trades, teams) are business-wide
  if (access.sharedStaff) return access.role === "MANAGER" ? "full" : access.isAssistantManager ? "colour" : "none";
  if (access.role === "MANAGER") return staffLocationId && staffLocationId === access.homeStore?.id ? "full" : "none";
  if (access.isAssistantManager && (access.editableStores === null || access.editableStores.some((s) => s.id === staffLocationId))) {
    return "colour";
  }
  return "none";
}

interface WithCategory {
  locationId?: string | null;
  categoryId?: string | null;
  category?: { id: string; name: string; color: string } | null;
}

// Strips category details from a staff member the viewer isn't allowed to see them for
export function redactCategory<T extends WithCategory>(access: Access, user: T): T {
  const visibility = categoryVisibility(access, user.locationId ?? null);
  if (visibility === "full" || !user.category) return visibility === "full" ? user : { ...user, categoryId: null, category: null };
  if (visibility === "colour") return { ...user, categoryId: null, category: { id: "", name: "", color: user.category.color } };
  return { ...user, categoryId: null, category: null };
}
