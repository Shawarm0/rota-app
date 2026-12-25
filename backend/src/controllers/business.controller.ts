import { RequestHandler } from "express";
import * as businessService from "../services/business.service.js";
import { setFeatures as savePlanFeatures } from "../services/plan.service.js";
import { binBusiness } from "../services/bin.service.js";
import { adminName } from "../lib/adminName.js";
import { writeAuditLog } from "../middleware/auditLog.js";
import { ForbiddenError } from "../lib/errors.js";

export const listBusinesses: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await businessService.listBusinesses());
  } catch (err) {
    next(err);
  }
};

export const createBusiness: RequestHandler = async (req, res, next) => {
  try {
    res.status(201).json(await businessService.createBusiness(req.body));
  } catch (err) {
    next(err);
  }
};

export const renameBusiness: RequestHandler = async (req, res, next) => {
  try {
    res.json(await businessService.renameBusiness(req.params.id as string, req.body.name));
  } catch (err) {
    next(err);
  }
};

export const setFeatures: RequestHandler = async (req, res, next) => {
  try {
    const business = await savePlanFeatures(req.params.id as string, req.body.features);
    writeAuditLog({ userId: req.user!.userId, action: "SET_PLAN", entity: "Business", entityId: business.id, details: { name: business.name, features: business.features } });
    res.json(business);
  } catch (err) {
    next(err);
  }
};

export const deleteBusiness: RequestHandler = async (req, res, next) => {
  try {
    const id = req.params.id as string;
    if (req.user!.businessId === id) throw new ForbiddenError("You can't delete the business your own account belongs to");
    const result = await binBusiness(id, req.body.name, await adminName(req));
    // Kept against the admin's account, so there's a record of which business went and when
    writeAuditLog({ userId: req.user!.userId, action: "BIN", entity: "Business", entityId: id, details: result });
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const listActivity: RequestHandler = async (req, res, next) => {
  try {
    res.json(await businessService.listActivity(req.params.id as string));
  } catch (err) {
    next(err);
  }
};

export const deleteActivity: RequestHandler = async (req, res, next) => {
  try {
    res.json(await businessService.deleteActivity(req.params.id as string, req.body.ids));
  } catch (err) {
    next(err);
  }
};
