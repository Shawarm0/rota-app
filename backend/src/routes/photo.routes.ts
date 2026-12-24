import { Router } from "express";
import { z } from "zod";
import * as photos from "../services/photo.service.js";
import { authenticate } from "../middleware/auth.js";
import { authorize } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { auditLog } from "../middleware/auditLog.js";

const handle =
  (fn: (req: import("express").Request, res: import("express").Response) => Promise<unknown>) =>
  (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) =>
    fn(req, res).catch(next);

// Public: <img> tags can't send a sign-in, so the random key in the link is what keeps it private.
// A new upload gets a new key, so each picture can be cached for good.
export const publicPhotoRoutes = Router();
publicPhotoRoutes.get(
  "/:key",
  handle(async (req, res) => {
    const photo = await photos.get(String(req.params.key));
    res.setHeader("Content-Type", photo.contentType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    // Only ever an image, never a page
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    // Prisma hands bytes back as a plain Uint8Array, which Express would send as JSON
    res.send(Buffer.from(photo.data));
  }),
);

export const photoRoutes = Router();
photoRoutes.use(authenticate);
photoRoutes.get("/", handle(async (req, res) => res.json(await photos.list(req))));
photoRoutes.put(
  "/me",
  validate(z.object({ image: z.string().max(Math.ceil((photos.MAX_PHOTO_BYTES * 4) / 3) + 64) })),
  handle(async (req, res) => res.json(await photos.setMine(req.user!.userId, req.body.image))),
);
photoRoutes.delete("/me", handle(async (req, res) => res.json(await photos.removeMine(req.user!.userId))));
photoRoutes.delete(
  "/:userId",
  authorize("SYSTEM_ADMIN", "OWNER"),
  auditLog("REMOVE_PHOTO", "User"),
  handle(async (req, res) => res.json(await photos.removeFor(req, String(req.params.userId)))),
);
