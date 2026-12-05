import { AsyncLocalStorage } from "node:async_hooks";
import { RequestHandler } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../lib/db.js";
import logger from "../lib/logger.js";

// The system admin behind a "Sign in as" request, so every log entry it writes says who really did it
export const auditContext = new AsyncLocalStorage<{ impersonatedBy: string }>();

export function writeAuditLog(data: {
  userId: string;
  action: string;
  entity: string;
  entityId?: string;
  details?: Prisma.InputJsonValue;
}) {
  const impersonatedBy = auditContext.getStore()?.impersonatedBy;
  if (impersonatedBy) {
    const d = data.details;
    const base = d && typeof d === "object" && !Array.isArray(d) ? (d as Prisma.InputJsonObject) : d === undefined ? {} : { value: d };
    data = { ...data, details: { ...base, impersonatedBy } };
  }
  prisma.auditLog
    .create({ data })
    .catch((err) => logger.error(err, "Failed to write audit log"));
}

export function auditLog(action: string, entity: string): RequestHandler {
  return (req, res, next) => {
    res.on("finish", () => {
      if (req.user && res.statusCode < 400) {
        writeAuditLog({
          userId: req.user.userId,
          action,
          entity,
          entityId: (req.params.id as string) || undefined,
          // Done by a system admin signed in as this person: say who really did it
          details: { method: req.method, path: req.path, ...(req.user.impersonatorId && { impersonatedBy: req.user.impersonatorId }) },
        });
      }
    });
    next();
  };
}
