import type { Prisma } from "@prisma/client";
import prisma from "../lib/db.js";
import { hashPassword, verifyNoAccount, verifyPassword } from "../lib/password.js";
import { signAccessToken, signRefreshToken, verifyRefreshToken, TokenPayload } from "../lib/jwt.js";
import { AppError, UnauthorizedError } from "../lib/errors.js";
import { findStoreManagerIds } from "./recipients.service.js";
import { sendPush } from "./push.service.js";
import { noteUse } from "./usage.service.js";
import { noteSignIn, type SignInResult } from "./signIn.service.js";
import { closedNow, MAINTENANCE_TEXT } from "./status.service.js";
import { readTicket, ticketFor, useCode } from "./twoStep.service.js";
import { CLOSED, CLOSED_TEXT, closedBecause } from "../lib/billing.js";

const include = {
  location: { select: { id: true, name: true } },
  business: { select: { id: true, name: true, placeWord: true, placeWordPlural: true, sharedStaff: true, rotaWeeks: true, features: true, ...CLOSED } },
} satisfies Prisma.UserInclude;
type SigningIn = Prisma.UserGetPayload<{ include: typeof include }>;

export async function login(email: string, password: string, device: string | null) {
  // As typed first, then ignoring capitals (phones like to add one)
  const user =
    (await prisma.user.findUnique({ where: { email }, include })) ??
    (await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, include }));
  const note = (result: SignInResult) => noteSignIn({ email, userId: user?.id, result, device });
  if (!user || !user.active) {
    note(user ? "DEACTIVATED" : "NO_ACCOUNT");
    await verifyNoAccount(password);
    throw new UnauthorizedError("Invalid email or password");
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    note("WRONG_PASSWORD");
    throw new UnauthorizedError("Invalid email or password");
  }

  // Only said once the password is right, so it can't be used to find accounts
  const closed = closedBecause(user.business);
  if (closed) {
    note("CLOSED");
    throw new AppError(403, CLOSED_TEXT[closed], "PAUSED");
  }
  const closure = user.role === "SYSTEM_ADMIN" ? null : await closedNow();
  if (closure) {
    note("MAINTENANCE");
    throw new AppError(503, closure.message || MAINTENANCE_TEXT, "MAINTENANCE");
  }

  // Half way there: the code from their authenticator app comes next
  if (user.twoStepOnAt) return { needsCode: true as const, ticket: ticketFor(user.id) };
  return signIn(user, device);
}

// Six wrong codes in 15 minutes is enough guessing, wherever they come from
const MAX_CODES = 6;

export async function loginWithCode(ticket: string, code: string, device: string | null) {
  const user = await prisma.user.findUnique({ where: { id: readTicket(ticket) }, include });
  if (!user || !user.active || !user.twoStepOnAt) throw new UnauthorizedError("Sign in again");
  const wrong = await prisma.signIn.count({ where: { userId: user.id, result: "WRONG_CODE", createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } });
  if (wrong >= MAX_CODES) throw new AppError(429, "Too many wrong codes. Wait 15 minutes and try again.", "RATE_LIMIT");
  if (!(await useCode(user, code))) {
    // Waited for, so quick guesses are all counted
    await prisma.signIn.create({ data: { email: user.email.toLowerCase(), userId: user.id, result: "WRONG_CODE", device } });
    throw new UnauthorizedError("That code isn't right. Check the newest one in your app.");
  }
  return signIn(user, device);
}

async function signIn(user: SigningIn, device: string | null) {
  const payload: TokenPayload = {
    userId: user.id,
    role: user.role,
    businessId: user.businessId,
  };

  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  await prisma.session.create({
    data: {
      userId: user.id,
      refreshToken,
      expiresAt,
    },
  });
  noteUse(user);
  noteSignIn({ email: user.email, userId: user.id, result: "OK", device });

  const { pausedAt: _p, trialEndsOn: _t, closeAfterTrial: _c, paidUntil: _u, ...business } = user.business ?? {};
  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      isAssistantManager: user.isAssistantManager,
      businessId: user.businessId,
      locationId: user.locationId,
      location: user.location,
      // What their plan includes, so the first screen already has the right pages
      business: user.business && business,
    },
  };
}

export async function refresh(refreshToken: string) {
  let payload: TokenPayload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new UnauthorizedError("Invalid refresh token");
  }

  const session = await prisma.session.findUnique({ where: { refreshToken } });
  if (!session || session.expiresAt < new Date()) {
    if (session) {
      await prisma.session.delete({ where: { id: session.id } });
    }
    throw new UnauthorizedError("Refresh token expired or revoked");
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId }, include: { business: { select: CLOSED } } });
  if (!user || !user.active) {
    throw new UnauthorizedError("User not found or disabled");
  }
  const closed = closedBecause(user.business);
  if (closed) throw new UnauthorizedError(CLOSED_TEXT[closed]);

  const newPayload: TokenPayload = {
    userId: user.id,
    role: user.role,
    businessId: user.businessId,
  };

  const newAccessToken = signAccessToken(newPayload);
  const newRefreshToken = signRefreshToken(newPayload);

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  // Only if the token is still the current one, so two refreshes at once can't both use it
  const { count } = await prisma.session.updateMany({
    where: { id: session.id, refreshToken },
    data: { refreshToken: newRefreshToken, expiresAt },
  });
  if (!count) throw new UnauthorizedError("Refresh token expired or revoked");
  noteUse(user);

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logout(refreshToken: string) {
  await prisma.session.deleteMany({ where: { refreshToken } });
}

// There's no email service, so a forgotten password goes to the people who can set a new one:
// the store's managers and the owner for staff, the owner for store managers, system admins for owners.
export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findFirst({
    where: { email: { equals: email.trim(), mode: "insensitive" } },
    select: { id: true, firstName: true, lastName: true, role: true, active: true, businessId: true, locationId: true },
  });
  if (!user || !user.active || user.role === "SYSTEM_ADMIN") return;

  // One request an hour is enough; more would only repeat the same alert
  const recent = await prisma.notification.findFirst({
    where: {
      createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
      data: { path: ["requestUserId"], equals: user.id },
    },
    select: { id: true },
  });
  if (recent) return;

  let recipientIds: string[] = [];
  if (user.role === "OWNER") {
    const admins = await prisma.user.findMany({ where: { role: "SYSTEM_ADMIN", active: true }, select: { id: true } });
    recipientIds = admins.map((a) => a.id);
  } else if (user.businessId && user.role === "MANAGER") {
    const owners = await prisma.user.findMany({ where: { businessId: user.businessId, role: "OWNER", active: true }, select: { id: true } });
    recipientIds = owners.map((o) => o.id);
  } else if (user.businessId) {
    recipientIds = await findStoreManagerIds(user.businessId, user.locationId, user.id);
  }
  if (!recipientIds.length) return;

  const notifications = recipientIds.map((id) => ({
    userId: id,
    title: "Password reset requested",
    body: `${user.firstName} ${user.lastName} can't sign in and asked for a new password.`,
    data: { type: "PASSWORD_RESET_REQUEST", requestUserId: user.id },
  }));
  await prisma.notification.createMany({ data: notifications });
  sendPush(notifications);
}
