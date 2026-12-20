import { RequestHandler } from "express";
import { verifyAccessToken } from "../lib/jwt.js";
import { UnauthorizedError } from "../lib/errors.js";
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
  try {
    ({ userId, imp } = verifyAccessToken(header.slice(7)));
  } catch {
    throw new UnauthorizedError("Invalid or expired token");
  }

  // Checked against the database on every request so disabled accounts and role changes apply straight away.
  // "Sign in as" also needs the admin behind it to still be an active system admin.
  Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, businessId: true, active: true, business: { select: { placeWord: true, placeWordPlural: true } } },
    }),
    imp ? prisma.user.findUnique({ where: { id: imp }, select: { role: true, active: true } }) : null,
  ])
    .then(([user, admin]) => {
      if (!user || !user.active) return next(new UnauthorizedError("Account not found or disabled"));
      if (imp && (!admin || !admin.active || admin.role !== "SYSTEM_ADMIN")) return next(new UnauthorizedError("Signed in as someone else by an admin who no longer can"));
      req.user = { userId, role: user.role, businessId: user.businessId, ...(imp && { impersonatorId: imp }) };
      // The rest of the request speaks the business's word for its places (store, site...)
      withPlaceWords(placeWordsOf(user.business), () => {
        if (imp) auditContext.run({ impersonatedBy: imp }, () => next());
        else next();
      });
    })
    .catch(next);
};
