import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/db.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { auditLog } from "../middleware/auditLog.js";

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
        select: { id: true, name: true, placeWord: true, placeWordPlural: true },
      });
      res.json(business);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
