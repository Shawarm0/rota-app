import { RequestHandler } from "express";
import * as authService from "../services/auth.service.js";
import { deviceName } from "../services/signIn.service.js";
import * as twoStep from "../services/twoStep.service.js";
import { writeAuditLog } from "../middleware/auditLog.js";
import { bannersFor, closedNow, MAINTENANCE_TEXT } from "../services/status.service.js";
import { getAccess } from "../middleware/authorize.js";

export const login: RequestHandler = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await authService.login(email, password, deviceName(req.get("user-agent")));
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const loginCode: RequestHandler = async (req, res, next) => {
  try {
    res.json(await authService.loginWithCode(req.body.ticket, req.body.code, deviceName(req.get("user-agent"))));
  } catch (err) {
    next(err);
  }
};

// Two-step sign-in on the admin's own account
export const twoStepStart: RequestHandler = async (req, res, next) => {
  try {
    res.json(await twoStep.start(req.user!.userId, req.body.password));
  } catch (err) {
    next(err);
  }
};
export const twoStepConfirm: RequestHandler = async (req, res, next) => {
  try {
    const result = await twoStep.confirm(req.user!.userId, req.body.code);
    writeAuditLog({ userId: req.user!.userId, action: "TWO_STEP_ON", entity: "User", entityId: req.user!.userId });
    res.json(result);
  } catch (err) {
    next(err);
  }
};
export const twoStepOff: RequestHandler = async (req, res, next) => {
  try {
    await twoStep.turnOff(req.user!.userId, req.body.password);
    writeAuditLog({ userId: req.user!.userId, action: "TWO_STEP_OFF", entity: "User", entityId: req.user!.userId });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

// Whether Rota is open, for the sign-in page and anyone turned away
export const open: RequestHandler = async (_req, res, next) => {
  try {
    const c = await closedNow();
    res.json(c ? { open: false, message: c.message || MAINTENANCE_TEXT, until: c.endsAt } : { open: true });
  } catch (err) {
    next(err);
  }
};

export const banners: RequestHandler = async (req, res, next) => {
  try {
    res.json(await bannersFor(req.user!));
  } catch (err) {
    next(err);
  }
};

export const refresh: RequestHandler = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    const result = await authService.refresh(refreshToken);
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const logout: RequestHandler = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    await authService.logout(refreshToken);
    res.json({ message: "Logged out" });
  } catch (err) {
    next(err);
  }
};

export const me: RequestHandler = async (req, res, next) => {
  try {
    const { default: prisma } = await import("../lib/db.js");
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isAssistantManager: true,
        businessId: true,
        locationId: true,
        location: { select: { id: true, name: true } },
        business: { select: { id: true, name: true, placeWord: true, placeWordPlural: true, sharedStaff: true, rotaWeeks: true, features: true } },
        active: true,
        phone: true,
        mutedAlerts: true,
        navLayout: true,
        calendarToken: true,
        twoStepOnAt: true,
        recoveryCodes: true,
      },
    });
    // Stores this person can change (null means every store), so the app can hide what they can't edit
    const access = await getAccess(req);
    const { twoStepOnAt, recoveryCodes, ...me } = user!;
    res.json({ ...me, twoStep: twoStepOnAt ? { on: true, recoveryCodesLeft: recoveryCodes.length } : { on: false }, editableStores: access.editableStores, calendarStores: access.calendarStores });
  } catch (err) {
    next(err);
  }
};

export const forgotPassword: RequestHandler = async (req, res, next) => {
  try {
    await authService.requestPasswordReset(req.body.email);
    // The same answer whether or not the email has an account, so it can't be used to find accounts
    res.json({ message: "If that email has an account, we've asked your manager to set you a new password." });
  } catch (err) {
    next(err);
  }
};
