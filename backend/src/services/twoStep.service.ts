import crypto from "crypto";
import jwt from "jsonwebtoken";
import prisma from "../lib/db.js";
import { env } from "../config/env.js";
import { AppError, NotFoundError, UnauthorizedError } from "../lib/errors.js";
import { verifyPassword } from "../lib/password.js";

// Two-step sign-in for system admins: after the password, a six-digit code from an authenticator app (TOTP,
// RFC 6238), or one of eight recovery codes that each work once.

const STEP_SECONDS = 30;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function toBase32(bytes: Buffer) {
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((c) => BASE32[parseInt(c.padEnd(5, "0"), 2)]).join("");
}

function codeAt(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac("sha1", secret).update(counter).digest();
  const at = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// The step a code belongs to: this one, or either side of it for a clock that's a little out
function stepOf(secret: Buffer, code: string) {
  const now = Math.floor(Date.now() / 1000 / STEP_SECONDS);
  return [now, now - 1, now + 1].find((s) => same(codeAt(secret, s), code)) ?? null;
}

// The key is no use to someone who only has a copy of the database
const sealingKey = crypto.createHash("sha256").update(`two-step:${env.JWT_SECRET}`).digest();
function seal(secret: Buffer) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", sealingKey, iv);
  return Buffer.concat([iv, c.update(secret), c.final(), c.getAuthTag()]).toString("base64");
}
// Null if JWT_SECRET has changed since; recovery codes still work then
function unseal(sealed: string): Buffer | null {
  try {
    const raw = Buffer.from(sealed, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", sealingKey, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(-16));
    return Buffer.concat([d.update(raw.subarray(12, -16)), d.final()]);
  } catch {
    return null;
  }
}

const tidyRecovery = (code: string) => code.toUpperCase().replace(/[^A-Z2-9]/g, "");
const hashRecovery = (code: string) => crypto.createHash("sha256").update(tidyRecovery(code)).digest("hex");
function newRecoveryCodes() {
  // No 0/O or 1/I to mix up
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => {
    const c = Array.from(crypto.randomBytes(10), (b) => letters[b % 32]).join("");
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  });
}

async function checkPassword(userId: string, password: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, passwordHash: true, twoStepSecret: true, twoStepOnAt: true } });
  if (!user) throw new NotFoundError("User");
  if (!(await verifyPassword(password, user.passwordHash))) throw new AppError(400, "That password isn't right");
  return user;
}

// A new key to scan. Nothing changes until a code from it is confirmed.
export async function start(userId: string, password: string) {
  const user = await checkPassword(userId, password);
  if (user.twoStepOnAt) throw new AppError(400, "Two-step sign-in is already on");
  const secret = crypto.randomBytes(20);
  await prisma.user.update({ where: { id: userId }, data: { twoStepSecret: seal(secret) } });
  const key = toBase32(secret);
  return { key, uri: `otpauth://totp/${encodeURIComponent(`Rota:${user.email}`)}?secret=${key}&issuer=Rota` };
}

export async function confirm(userId: string, code: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { twoStepSecret: true, twoStepOnAt: true } });
  if (!user?.twoStepSecret || user.twoStepOnAt) throw new AppError(400, "Start again to turn on two-step sign-in");
  const secret = unseal(user.twoStepSecret);
  const step = secret && stepOf(secret, code.replace(/\s/g, ""));
  if (!step) throw new AppError(400, "That code isn't right. Check the newest one in your app.");
  const codes = newRecoveryCodes();
  await prisma.user.update({ where: { id: userId }, data: { twoStepOnAt: new Date(), twoStepLastUsed: step, recoveryCodes: codes.map(hashRecovery) } });
  return { recoveryCodes: codes };
}

const OFF = { twoStepSecret: null, twoStepOnAt: null, twoStepLastUsed: null, recoveryCodes: [] };

export async function turnOff(userId: string, password: string) {
  await checkPassword(userId, password);
  await prisma.user.update({ where: { id: userId }, data: OFF });
}

// For another admin who has lost their phone and their recovery codes
export async function turnOffFor(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { firstName: true, lastName: true, twoStepOnAt: true } });
  if (!user) throw new NotFoundError("User");
  if (!user.twoStepOnAt) throw new AppError(400, "They don't have two-step sign-in on");
  await prisma.user.update({ where: { id }, data: OFF });
  return `${user.firstName} ${user.lastName}`;
}

// ---------- Signing in

// Says the password was right, for five minutes. Signed with its own key, so it's never taken for a sign-in.
const ticketKey = `${env.JWT_SECRET}:two-step-ticket`;
export const ticketFor = (userId: string) => jwt.sign({ userId }, ticketKey, { expiresIn: "5m" });
export function readTicket(ticket: string): string {
  try {
    return (jwt.verify(ticket, ticketKey) as { userId: string }).userId;
  } catch {
    throw new UnauthorizedError("That took too long. Sign in again.");
  }
}

// Whether the code is good, using it up so it can't be used again
export async function useCode(user: { id: string; twoStepSecret: string | null; twoStepLastUsed: number | null; recoveryCodes: string[] }, typed: string) {
  const digits = typed.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    const secret = user.twoStepSecret && unseal(user.twoStepSecret);
    const step = secret ? stepOf(secret, digits) : null;
    if (!step) return false;
    const { count } = await prisma.user.updateMany({ where: { id: user.id, OR: [{ twoStepLastUsed: null }, { twoStepLastUsed: { lt: step } }] }, data: { twoStepLastUsed: step } });
    return count === 1;
  }
  const hash = hashRecovery(typed);
  if (!user.recoveryCodes.includes(hash)) return false;
  const { count } = await prisma.user.updateMany({ where: { id: user.id, recoveryCodes: { has: hash } }, data: { recoveryCodes: user.recoveryCodes.filter((c) => c !== hash) } });
  return count === 1;
}
