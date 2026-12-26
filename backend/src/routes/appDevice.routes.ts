import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { AppError, ForbiddenError, UnauthorizedError } from "../lib/errors.js";
import { NAMES } from "../lib/features.js";
import * as devices from "../services/appDevice.service.js";
import { setCards } from "../services/clockInCard.service.js";
import { endBreak, startBreak } from "../services/time.service.js";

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

const onPlan: RequestHandler = (_req, res, next) =>
  next(devices.canClock(deviceOf(res)) ? undefined : new AppError(403, `Your plan doesn't include ${NAMES.TIMESHEETS}`, "NOT_IN_PLAN"));

// "Start break" and "End break" on the Lock Screen, while clocked in. The rest of clocking needs the web
// app: where the phone is, or a way to undo it.
router.post(
  "/me/break/start",
  deviceAuth,
  onPlan,
  handle(async (_req, res) => {
    await startBreak(deviceOf(res).user.id);
    res.status(204).end();
  }),
);
router.post(
  "/me/break/end",
  deviceAuth,
  onPlan,
  handle(async (_req, res) => {
    await endBreak(deviceOf(res).user.id);
    res.status(204).end();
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

// Its cards to clock in: the token for starting one from here (none if they're switched off), and the
// shifts it has one for already
router.put(
  "/me/cards",
  deviceAuth,
  validate(
    z.object({
      token: z.string().regex(/^[0-9a-f]{32,400}$/i).nullable(),
      environment: z.enum(["sandbox", "production"]),
      planned: z.array(z.string().max(80)).max(60),
    }),
  ),
  handle(async (req, res) => {
    await setCards(deviceOf(res).id, { ...req.body, token: req.body.token?.toLowerCase() ?? null });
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
