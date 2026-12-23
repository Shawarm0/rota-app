import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ForbiddenError, UnauthorizedError } from "../lib/errors.js";
import * as devices from "../services/appDevice.service.js";

// The Rota iOS app on someone's phone

const router = Router();

const handle =
  (fn: (...args: Parameters<RequestHandler>) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

// Signed in on the web app inside the iOS app: the phone gets its own key
router.post(
  "/",
  authenticate,
  validate(z.object({ name: z.string().trim().max(60).optional() })),
  handle(async (req, res) => {
    // Their phone isn't the admin's, and the admin's phone isn't theirs
    if (req.user!.impersonatorId) throw new ForbiddenError("A “Sign in as” session can't set up a phone");
    res.status(201).json(await devices.register(req.user!.userId, req.body.name));
  }),
);

// Everything else is the app itself, with that key
const deviceAuth: RequestHandler = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Device ")) return next(new UnauthorizedError("Missing device key"));
  devices
    .authenticate(header.slice(7))
    .then((device) => {
      res.locals.device = device;
      next();
    })
    .catch(next);
};
const deviceOf = (res: Parameters<RequestHandler>[1]) => res.locals.device as devices.Device;

// Coming shifts and clock state, for the widget and clock-in reminders
router.get(
  "/me/summary",
  deviceAuth,
  handle(async (_req, res) => {
    res.set("Cache-Control", "no-store").json(await devices.summary(deviceOf(res)));
  }),
);

// Notifications allowed on the phone
router.put(
  "/me/push",
  deviceAuth,
  validate(z.object({ token: z.string().regex(/^[0-9a-f]{32,200}$/i), environment: z.enum(["sandbox", "production"]) })),
  handle(async (req, res) => {
    await devices.setPushToken(deviceOf(res).id, req.body.token.toLowerCase(), req.body.environment);
    res.status(204).end();
  }),
);

// Notifications turned off in the app
router.delete(
  "/me/push",
  deviceAuth,
  handle(async (_req, res) => {
    await devices.clearPushToken(deviceOf(res).id);
    res.status(204).end();
  }),
);

// Signed out in the app
router.delete(
  "/me",
  deviceAuth,
  handle(async (_req, res) => {
    await devices.signOut(deviceOf(res).id);
    res.status(204).end();
  }),
);

export default router;
