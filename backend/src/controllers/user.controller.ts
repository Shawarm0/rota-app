import { binPerson } from "../services/bin.service.js";
import { adminName } from "../lib/adminName.js";
import { writeAuditLog } from "../middleware/auditLog.js";
import { RequestHandler } from "express";
import { Role } from "@prisma/client";
import * as userService from "../services/user.service.js";
import { param } from "../lib/params.js";
import { assertCanManageUser, canManageStaff, categoryVisibility, getAccess, getVisibleStoreIds, redactCategory } from "../middleware/authorize.js";
import { ForbiddenError } from "../lib/errors.js";
import { term } from "../lib/terms.js";

export const createUser: RequestHandler = async (req, res, next) => {
  try {
    const access = await getAccess(req);
    // Shared staff: a new employee belongs to no site (assistant managers still look after one)
    const shared = access.sharedStaff && (req.body.role ?? "EMPLOYEE") === "EMPLOYEE" && !req.body.isAssistantManager;
    if (shared) {
      req.body.locationId = null;
      delete req.body.workStoreIds;
    } else if (access.editableStores !== null) {
      // Store managers and store-based assistant managers add staff to their own stores
      req.body.locationId ??= access.homeStore?.id;
      if (!access.editableStores.some((s) => s.id === req.body.locationId)) {
        throw new ForbiddenError(`You can only add staff to ${term.stores} you manage`);
      }
    }
    if (req.body.categoryId && categoryVisibility(access, req.body.locationId ?? null) !== "full") {
      throw new ForbiddenError(`Only managers can set roles`);
    }
    const user = await userService.createUser(req.body, req.user!.role, req.user!.businessId);
    res.status(201).json(redactCategory(access, user));
  } catch (err) {
    next(err);
  }
};

export const listUsers: RequestHandler = async (req, res, next) => {
  try {
    // ?role=EMPLOYEE,MANAGER
    const roles = (req.query.role as string | undefined)?.split(",").filter(Boolean) as Role[] | undefined;
    // Store-based assistant managers only see staff at their own store
    const visible = await getVisibleStoreIds(req);
    const requested = req.query.locationId as string | undefined;
    const locationIds = requested ? (visible && !visible.includes(requested) ? [] : [requested]) : visible;
    const access = await getAccess(req);
    const users = await userService.listUsers(
      req.user!.role === "SYSTEM_ADMIN" ? null : req.user!.businessId,
      roles,
      locationIds,
      access.sharedStaff,
    );
    res.json(users.map((u) => redactCategory(access, u)));
  } catch (err) {
    next(err);
  }
};

export const getUser: RequestHandler = async (req, res, next) => {
  try {
    const user = await userService.getUser(param(req, "id"));
    const isSelf = user.id === req.user!.userId;
    const visible = await getVisibleStoreIds(req);
    const canSee =
      req.user!.role === "SYSTEM_ADMIN" ||
      (user.businessId === req.user!.businessId &&
        (await canManageStaff(req)) &&
        (!visible ||
          (user.locationId !== null && visible.includes(user.locationId)) ||
          // Shared staff belong to the whole business
          ((await getAccess(req)).sharedStaff && user.role === "EMPLOYEE")));
    if (!isSelf && !canSee) {
      throw new ForbiddenError("You can't view this person");
    }
    res.json(redactCategory(await getAccess(req), user));
  } catch (err) {
    next(err);
  }
};

export const updateUser: RequestHandler = async (req, res, next) => {
  try {
    await assertCanManageUser(req, param(req, "id"));
    const access = await getAccess(req);
    const isOwner = access.role === "OWNER" || access.role === "SYSTEM_ADMIN";
    if ((req.body.role !== undefined || req.body.storeAccess !== undefined) && !isOwner) {
      throw new ForbiddenError(`Only the owner can change ${term.store} managers`);
    }
    // The owner or the person's store manager decides where else they work
    if (req.body.workStoreIds !== undefined && !isOwner && access.role !== "MANAGER") {
      throw new ForbiddenError(`Only the owner or ${term.aStore} manager can change where someone works`);
    }
    if (req.body.isAssistantManager !== undefined && !isOwner && access.role !== "MANAGER") {
      throw new ForbiddenError("Only managers can assign assistant managers");
    }
    if (
      req.body.locationId !== undefined &&
      access.editableStores !== null &&
      !access.editableStores.some((s) => s.id === req.body.locationId)
    ) {
      throw new ForbiddenError(`You can only move staff to ${term.stores} you manage`);
    }
    if (req.body.categoryId !== undefined) {
      const target = await userService.getUser(param(req, "id"));
      const store = req.body.locationId !== undefined ? req.body.locationId : target.locationId;
      if (categoryVisibility(access, store) !== "full") {
        throw new ForbiddenError(`Only managers can set roles`);
      }
    }
    const user = await userService.updateUser(param(req, "id"), req.body);
    res.json(redactCategory(access, user));
  } catch (err) {
    next(err);
  }
};

export const disableUser: RequestHandler = async (req, res, next) => {
  try {
    if (param(req, "id") === req.user!.userId) throw new ForbiddenError("You can't disable your own account");
    await assertCanManageUser(req, param(req, "id"));
    const result = await userService.disableUser(param(req, "id"));
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const signOutEverywhere: RequestHandler = async (req, res, next) => {
  try {
    await assertCanManageUser(req, param(req, "id"));
    res.json(await userService.signOutEverywhere(param(req, "id")));
  } catch (err) {
    next(err);
  }
};

export const enableUser: RequestHandler = async (req, res, next) => {
  try {
    await assertCanManageUser(req, param(req, "id"));
    const result = await userService.enableUser(param(req, "id"));
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const resetPassword: RequestHandler = async (req, res, next) => {
  try {
    await assertCanManageUser(req, param(req, "id"));
    await userService.resetPassword(param(req, "id"), req.body.newPassword);
    res.json({ message: "Password reset" });
  } catch (err) {
    next(err);
  }
};

export const deleteUser: RequestHandler = async (req, res, next) => {
  try {
    // Into the bin, for 30 days
    const id = param(req, "id");
    const { name } = await binPerson(id, await adminName(req));
    writeAuditLog({ userId: req.user!.userId, action: "BIN", entity: "User", entityId: id, details: { name } });
    res.json({ message: "User deleted" });
  } catch (err) {
    next(err);
  }
};

export const accountDeletionInfo: RequestHandler = async (req, res, next) => {
  try {
    res.json(await userService.accountDeletionInfo(req.user!.userId));
  } catch (err) {
    next(err);
  }
};

export const deleteOwnAccount: RequestHandler = async (req, res, next) => {
  try {
    res.json(await userService.deleteOwnAccount(req.user!.userId, req.user!.impersonatorId, req.body.password, req.body.businessName));
  } catch (err) {
    next(err);
  }
};

export const changePassword: RequestHandler = async (req, res, next) => {
  try {
    await userService.changePassword(req.user!.userId, req.body.currentPassword, req.body.newPassword);
    res.json({ message: "Password changed" });
  } catch (err) {
    next(err);
  }
};

export const updateProfile: RequestHandler = async (req, res, next) => {
  try {
    res.json(await userService.updateProfile(req.user!.userId, req.body));
  } catch (err) {
    next(err);
  }
};

export const enableCalendarFeed: RequestHandler = async (req, res, next) => {
  try {
    res.json({ calendarToken: await userService.resetCalendarToken(req.user!.userId) });
  } catch (err) {
    next(err);
  }
};

export const disableCalendarFeed: RequestHandler = async (req, res, next) => {
  try {
    await userService.clearCalendarToken(req.user!.userId);
    res.json({ calendarToken: null });
  } catch (err) {
    next(err);
  }
};
