import { RequestHandler } from "express";
import * as adminService from "../services/admin.service.js";
import { writeAuditLog } from "../middleware/auditLog.js";
import { param } from "../lib/params.js";

// Wraps a handler so errors reach the error handler
const handle =
  (fn: (...args: Parameters<RequestHandler>) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

// Admin actions are logged with names, so the activity log reads as sentences
const log = (req: Parameters<RequestHandler>[0], action: string, entity: string, entityId: string | undefined, details: Record<string, unknown>) =>
  writeAuditLog({ userId: req.user!.userId, action, entity, entityId, details: details as never });

export const overview = handle(async (_req, res) => {
  res.json(await adminService.overview());
});

export const activity = handle(async (req, res) => {
  const q = req.query;
  res.json(
    await adminService.activity({
      businessId: str(q.businessId),
      userId: str(q.userId),
      action: str(q.action),
      before: str(q.before),
      limit: q.limit ? Number(q.limit) : undefined,
    }),
  );
});

export const activityActions = handle(async (_req, res) => {
  res.json(await adminService.activityActions());
});

export const businessDetail = handle(async (req, res) => {
  res.json(await adminService.businessDetail(param(req, "id")));
});

export const exportBusiness = handle(async (req, res) => {
  const data = await adminService.exportBusiness(param(req, "id"));
  log(req, "EXPORT", "Business", data.business.id, { business: data.business.name });
  const slug = data.business.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-${data.exportedAt.slice(0, 10)}.json"`);
  res.json(data);
});

export const createStore = handle(async (req, res) => {
  const store = await adminService.createStore(param(req, "id"), req.body.name);
  log(req, "CREATE", "Location", store.id, { name: store.name });
  res.status(201).json(store);
});

export const renameStore = handle(async (req, res) => {
  const store = await adminService.renameStore(param(req, "id"), req.body.name);
  log(req, "UPDATE", "Location", store.id, { from: store.previousName, name: store.name });
  res.json(store);
});

export const deleteStore = handle(async (req, res) => {
  const store = await adminService.deleteStore(param(req, "id"));
  log(req, "DELETE", "Location", store.id, { name: store.name });
  res.status(204).end();
});

export const signOutBusiness = handle(async (req, res) => {
  const result = await adminService.signOutBusiness(param(req, "id"));
  log(req, "SIGN_OUT", "Business", param(req, "id"), result);
  res.json(result);
});

export const personDetail = handle(async (req, res) => {
  res.json(await adminService.personDetail(param(req, "id")));
});

export const setRole = handle(async (req, res) => {
  const person = await adminService.setRole(param(req, "id"), req.body);
  log(req, "UPDATE_ROLE", "User", person.id, { name: `${person.firstName} ${person.lastName}`, role: person.role, store: person.location?.name ?? null });
  res.json(person);
});

export const endSession = handle(async (req, res) => {
  const ended = await adminService.endSession(param(req, "id"));
  log(req, "END_SESSION", "User", ended.userId, { name: ended.name });
  res.status(204).end();
});

export const signInAs = handle(async (req, res) => {
  const result = await adminService.signInAs(req.user!.userId, param(req, "id"));
  log(req, "SIGN_IN_AS", "User", result.user.id, { name: `${result.user.firstName} ${result.user.lastName}` });
  res.json(result);
});

export const audienceSize = handle(async (req, res) => {
  res.json(await adminService.audienceSize(req.body));
});

export const announce = handle(async (req, res) => {
  const result = await adminService.announce(req.body);
  const { title, body, businessId, locationId, roles } = req.body;
  // Kept in the activity log, which is also where past announcements are listed
  writeAuditLog({
    userId: req.user!.userId,
    action: "ANNOUNCE",
    entity: "Notification",
    details: { title, body, businessId: businessId ?? null, locationId: locationId ?? null, roles: roles ?? [], count: result.count },
  });
  res.json(result);
});

export const system = handle(async (_req, res) => {
  res.json(await adminService.system());
});

export const cleanUp = handle(async (req, res) => {
  const result = await adminService.cleanUp(req.body.what);
  log(req, "CLEAN_UP", "System", undefined, { what: req.body.what, removed: result.removed });
  res.json(result);
});
