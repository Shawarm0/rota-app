import { RequestHandler } from "express";
import * as locationService from "../services/location.service.js";
import { param } from "../lib/params.js";
import { assertCanEditStore, getVisibleStoreIds } from "../middleware/authorize.js";
import { NotFoundError } from "../lib/errors.js";

export const createLocation: RequestHandler = async (req, res, next) => {
  try {
    const location = await locationService.createLocation(req.user!.businessId!, req.body.name);
    res.status(201).json(location);
  } catch (err) {
    next(err);
  }
};

export const listLocations: RequestHandler = async (req, res, next) => {
  try {
    const locations = await locationService.listLocations(req.user!.businessId);
    const visible = await getVisibleStoreIds(req);
    res.json(visible ? locations.filter((l) => visible.includes(l.id)) : locations);
  } catch (err) {
    next(err);
  }
};

export const updateLocation: RequestHandler = async (req, res, next) => {
  try {
    const location = await locationService.updateLocation(param(req, "id"), req.body.name, req.user!.businessId!);
    res.json(location);
  } catch (err) {
    next(err);
  }
};

export const deleteLocation: RequestHandler = async (req, res, next) => {
  try {
    await locationService.deleteLocation(param(req, "id"), req.user!.businessId!);
    res.json({ message: "Location deleted" });
  } catch (err) {
    next(err);
  }
};

export const setStaffTargets: RequestHandler = async (req, res, next) => {
  try {
    const store = await locationService.findStore(req.user!.businessId!, param(req, "id"));
    if (!store) throw new NotFoundError("Location");
    await assertCanEditStore(req, store.name);
    res.json(await locationService.setStaffTargets(store.id, req.body.staffTargets));
  } catch (err) {
    next(err);
  }
};

export const setRotaLength: RequestHandler = async (req, res, next) => {
  try {
    const store = await locationService.findStore(req.user!.businessId!, param(req, "id"));
    if (!store) throw new NotFoundError("Location");
    await assertCanEditStore(req, store.name);
    res.json(await locationService.setRotaLength(store.id, req.body.rotaWeeks));
  } catch (err) {
    next(err);
  }
};
