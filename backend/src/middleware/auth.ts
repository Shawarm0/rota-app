import { RequestHandler } from "express";
import { verifyAccessToken } from "../lib/jwt.js";
import { AppError, UnauthorizedError } from "../lib/errors.js";
import { CLOSED, CLOSED_TEXT, closedBecause } from "../lib/billing.js";
import { closedNow, MAINTENANCE_TEXT } from "../services/status.service.js";
import { placeWordsOf, withPlaceWords } from "../lib/terms.js";
import prisma from "../lib/db.js";
import { auditContext } from "./auditLog.js";

export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new UnauthorizedError("Missing or invalid authorization header");
  }

  let userId: string;
  let imp: string | undefined;
  let issuedAt: number | undefined;
  try {
    ({ userId, imp, iat: issuedAt } = verifyAccessToken(header.slice(7)));
  } catch {
    throw new UnauthorizedError("Invalid or expired token");
  }

  // Checked against the database on every request so disabled accounts and role changes apply straight away.
  // "Sign in as" also needs the admin behind it to still be an active system admin.
  Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, businessId: true, active: true, signedOutAt: true, business: { select: { placeWord: true, placeWordPlural: true, features: true, ...CLOSED } } },
    }),
    imp ? prisma.user.findUnique({ where: { id: imp }, select: { role: true, active: true } }) : null,
    closedNow(),
  ])
    .then(([user, admin, closure]) => {
      if (!user || !user.active) return next(new UnauthorizedError("Account not found or disabled"));
      // Signed out of every device after this token was issued (iat is in whole seconds, so a token from that same second counts as before)
      if (user.signedOutAt && (issuedAt ?? 0) <= Math.floor(user.signedOutAt.getTime() / 1000)) {
        return next(new UnauthorizedError("You've been signed out. Sign in again."));
      }
      // The admin can still look in while a business, or all of Rota, is closed
      const closed = closedBecause(user.business);
      if (closed && !imp) return next(new UnauthorizedError(CLOSED_TEXT[closed]));
      if (closure && !imp && user.role !== "SYSTEM_ADMIN") return next(new AppError(503, closure.message || MAINTENANCE_TEXT, "MAINTENANCE"));
      if (imp && (!admin || !admin.active || admin.role !== "SYSTEM_ADMIN")) return next(new UnauthorizedError("Signed in as someone else by an admin who no longer can"));
      req.user = { userId, role: user.role, businessId: user.businessId, features: user.business?.features ?? [], ...(imp && { impersonatorId: imp }) };
      // The rest of the request speaks the business's word for its places (store, site...)
      withPlaceWords(placeWordsOf(user.business), () => {
        if (imp) auditContext.run({ impersonatedBy: imp }, () => next());
        else next();
      });
    })
    .catch(next);
};
