import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/db.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { auditLog } from "../middleware/auditLog.js";
import { rotaWeeksField } from "../validation/rota.schema.js";

// The owner's own business settings
const router = Router();
router.use(authenticate, authorize("OWNER"));

const word = z
  .string()
  .trim()
  .min(2, "At least 2 letters")
  .max(30)
  .regex(/^[\p{L}][\p{L} '&-]*$/u, "Letters, spaces, hyphens and apostrophes only");

// What they call their places of work: e.g. { one: "site", many: "sites" }, or null for "store"
router.patch(
  "/place-word",
  validate(z.object({ words: z.object({ one: word, many: word }).nullable() })),
  auditLog("UPDATE", "Business"),
  async (req, res, next) => {
    try {
      const words = req.body.words as { one: string; many: string } | null;
      const business = await prisma.business.update({
        where: { id: req.user!.businessId! },
        data: { placeWord: words?.one ?? null, placeWordPlural: words?.many ?? null },
        select: { id: true, name: true, placeWord: true, placeWordPlural: true, sharedStaff: true, rotaWeeks: true },
      });
      res.json(business);
    } catch (err) {
      next(err);
    }
  },
);

// How many weeks new rotas cover, for stores without their own length
router.patch("/rota-length", validate(z.object({ rotaWeeks: rotaWeeksField })), auditLog("UPDATE", "Business"), async (req, res, next) => {
  try {
    const business = await prisma.business.update({
      where: { id: req.user!.businessId! },
      data: { rotaWeeks: req.body.rotaWeeks as number },
      select: { id: true, name: true, placeWord: true, placeWordPlural: true, sharedStaff: true, rotaWeeks: true },
    });
    res.json(business);
  } catch (err) {
    next(err);
  }
});

// Whether staff work across every site. Turning it on frees employees from their home site (assistant
// managers keep the site they look after), and approves any "work at another site" requests still
// waiting, since none are needed any more. Turning it off leaves everyone where they are.
router.patch(
  "/shared-staff",
  validate(z.object({ sharedStaff: z.boolean() })),
  auditLog("UPDATE", "Business"),
  async (req, res, next) => {
    try {
      const businessId = req.user!.businessId!;
      const on = req.body.sharedStaff as boolean;
      const result = await prisma.$transaction(async (tx) => {
        const business = await tx.business.update({
          where: { id: businessId },
          data: { sharedStaff: on },
          select: { id: true, name: true, placeWord: true, placeWordPlural: true, sharedStaff: true, rotaWeeks: true },
        });
        if (!on) return { business, freed: 0, approved: 0 };
        const employees = { businessId, role: "EMPLOYEE" as const, isAssistantManager: false };
        const freed = await tx.user.updateMany({ where: { ...employees, locationId: { not: null } }, data: { locationId: null } });
        await tx.userWorkStore.deleteMany({ where: { user: employees } });
        const approved = await tx.shift.updateMany({ where: { rota: { businessId }, crossStoreStatus: "PENDING" }, data: { crossStoreStatus: "APPROVED" } });
        return { business, freed: freed.count, approved: approved.count };
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
