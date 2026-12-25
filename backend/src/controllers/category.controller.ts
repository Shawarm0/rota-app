import { Request, RequestHandler } from "express";
import * as categoryService from "../services/category.service.js";
import { findStore } from "../services/location.service.js";
import { param } from "../lib/params.js";
import { assertCanEditStore, assertUserAtStore, getAccess } from "../middleware/authorize.js";
import { ForbiddenError, NotFoundError } from "../lib/errors.js";
import { term } from "../lib/terms.js";

// Roles are shared by the whole business. Any manager can add one, but a store manager can't rename or
// delete one that other stores use.
async function assertCanChange(req: Request, id: string) {
  await categoryService.assertInBusiness(id, req.user!.businessId!);
  const access = await getAccess(req);
  if (access.editableStores === null) return;
  if (await categoryService.usedElsewhere(id, access.editableStores.map((s) => s.id))) {
    throw new ForbiddenError(`Other ${term.stores} use this role, so only the owner can change it`);
  }
}

export const createCategory: RequestHandler = async (req, res, next) => {
  try {
    res.status(201).json(await categoryService.createCategory(req.user!.businessId!, req.body.name, req.body.color));
  } catch (err) {
    next(err);
  }
};

export const listCategories: RequestHandler = async (req, res, next) => {
  try {
    // The system admin has no business of their own
    if (!req.user!.businessId) return void res.json([]);
    const { visibleStores } = await getAccess(req);
    const roles = await categoryService.listCategories(req.user!.businessId);
    // Only the numbers of stores they can see
    res.json(visibleStores ? roles.map((r) => ({ ...r, needs: r.needs.filter((n) => visibleStores.some((s) => s.id === n.locationId)) })) : roles);
  } catch (err) {
    next(err);
  }
};

export const updateCategory: RequestHandler = async (req, res, next) => {
  try {
    await assertCanChange(req, param(req, "id"));
    res.json(await categoryService.updateCategory(param(req, "id"), req.user!.businessId!, req.body));
  } catch (err) {
    next(err);
  }
};

export const deleteCategory: RequestHandler = async (req, res, next) => {
  try {
    await assertCanChange(req, param(req, "id"));
    await categoryService.deleteCategory(param(req, "id"));
    res.json({ message: "Role deleted" });
  } catch (err) {
    next(err);
  }
};

export const setNeeds: RequestHandler = async (req, res, next) => {
  try {
    await categoryService.assertInBusiness(param(req, "id"), req.user!.businessId!);
    const store = await findStore(req.user!.businessId!, req.body.locationId);
    if (!store) throw new NotFoundError("Location");
    await assertCanEditStore(req, store.name);
    res.json(await categoryService.setNeeds(param(req, "id"), store.id, req.body.days));
  } catch (err) {
    next(err);
  }
};

export const setPersonRoles: RequestHandler = async (req, res, next) => {
  try {
    // Anyone at a store they run, themselves included: a role changes nothing about what someone can do in the app
    await assertUserAtStore(req, param(req, "userId"));
    res.json(await categoryService.setPersonRoles(param(req, "userId"), req.user!.businessId!, req.body.categoryId, req.body.alsoRoleIds));
  } catch (err) {
    next(err);
  }
};
