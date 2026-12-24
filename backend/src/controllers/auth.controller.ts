import { RequestHandler } from "express";
import * as authService from "../services/auth.service.js";
import { getAccess } from "../middleware/authorize.js";

export const login: RequestHandler = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await authService.login(email, password);
    res.json(result);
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
      },
    });
    // Stores this person can change (null means every store), so the app can hide what they can't edit
    const access = await getAccess(req);
    res.json({ ...user, editableStores: access.editableStores, calendarStores: access.calendarStores });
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
