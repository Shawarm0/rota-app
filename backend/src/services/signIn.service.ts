import prisma from "../lib/db.js";
import logger from "../lib/logger.js";
import { closedBecause, CLOSED } from "../lib/billing.js";
import { NotFoundError } from "../lib/errors.js";
import { closedNow } from "./status.service.js";

// Who tried to sign in and how it went, so an admin can say why someone can't

export type SignInResult = "OK" | "WRONG_PASSWORD" | "WRONG_CODE" | "DEACTIVATED" | "CLOSED" | "MAINTENANCE" | "TOO_MANY" | "NO_ACCOUNT";

const DAY = 86_400_000;
export const KEEP_DAYS = 90;

// "Safari on iPhone", from what the browser says about itself
export function deviceName(ua: string | undefined): string | null {
  if (!ua) return null;
  const on = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "Chromebook" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : /iPhone|iPad/.test(ua) ? "Rota app" : null;
  return [browser, on].filter(Boolean).join(" on ") || null;
}

// Never holds up, or breaks, signing in
export function noteSignIn(entry: { email: string; userId?: string | null; result: SignInResult; device: string | null }) {
  void prisma.signIn
    .create({ data: { ...entry, email: entry.email.trim().toLowerCase().slice(0, 200), userId: entry.userId ?? null } })
    .catch((err) => logger.error(err, "Failed to note a sign-in"));
}

// Someone kept out for trying too often: noted once a minute at most, however hard they try
const lastNoted = new Map<string, number>();
export async function noteTooMany(typed: unknown, device: string | null) {
  if (typeof typed !== "string" || !typed.includes("@")) return;
  const email = typed.trim().toLowerCase().slice(0, 200);
  const now = Date.now();
  if (now - (lastNoted.get(email) ?? 0) < 60_000) return;
  if (lastNoted.size > 5000) lastNoted.clear();
  lastNoted.set(email, now);
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }).catch(() => null);
  noteSignIn({ email, userId: user?.id, result: "TOO_MANY", device });
}

export async function forgetOld() {
  const { count } = await prisma.signIn.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_DAYS * DAY) } } });
  return count;
}

// How many letters would need changing to turn one into the other
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// The same name at another address, or a slip or two of the finger
const looksLike = (typed: string, email: string) => typed !== email && ((typed.split("@")[0] === email.split("@")[0] && email.split("@")[0].length > 3) || distance(typed, email) <= 2);

// A person's recent tries, and what's stopping them if anything is
export async function signInsOf(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, role: true, active: true, business: { select: CLOSED } } });
  if (!user) throw new NotFoundError("User");
  const email = user.email.toLowerCase();
  const [tries, unknown, closure] = await Promise.all([
    prisma.signIn.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, result: true, device: true, createdAt: true } }),
    prisma.signIn.findMany({ where: { result: "NO_ACCOUNT", createdAt: { gt: new Date(Date.now() - 14 * DAY) } }, orderBy: { createdAt: "desc" }, take: 500, select: { email: true, createdAt: true } }),
    closedNow(),
  ]);
  const lastIn = tries.find((t) => t.result === "OK")?.createdAt ?? null;
  const failed = tries.filter((t) => !lastIn || t.createdAt > lastIn);
  // Typing an address that isn't quite theirs, since they last got in
  const typo = unknown.find((t) => (!lastIn || t.createdAt > lastIn) && looksLike(t.email, email));
  const count = (result: SignInResult) => failed.filter((t) => t.result === result).length;
  const closed = closedBecause(user.business);

  const problems: { code: string; count?: number; email?: string }[] = [];
  if (!user.active) problems.push({ code: "DEACTIVATED" });
  if (closed) problems.push({ code: closed });
  if (closure && user.role !== "SYSTEM_ADMIN") problems.push({ code: "MAINTENANCE" });
  if (typo) problems.push({ code: "WRONG_EMAIL", email: typo.email });
  if (count("WRONG_PASSWORD")) problems.push({ code: "WRONG_PASSWORD", count: count("WRONG_PASSWORD") });
  if (count("WRONG_CODE")) problems.push({ code: "WRONG_CODE", count: count("WRONG_CODE") });
  // It lifts by itself after 15 minutes
  if (failed[0]?.result === "TOO_MANY" && Date.now() - failed[0].createdAt.getTime() < 15 * 60_000) problems.push({ code: "TOO_MANY" });
  return { tries, lastIn, problems };
}

// People who have tried at least three times this week and not got in since
export async function havingTrouble() {
  return prisma.$queryRaw<{ id: string; firstName: string; lastName: string; business: string | null; tries: number; lastTry: Date }[]>`
    SELECT u."id", u."firstName", u."lastName", b."name" AS "business", COUNT(*)::int AS "tries", MAX(s."createdAt") AS "lastTry"
    FROM "SignIn" s JOIN "User" u ON u."id" = s."userId" AND u."deletedAt" IS NULL LEFT JOIN "Business" b ON b."id" = u."businessId"
    WHERE s."result" <> 'OK' AND s."createdAt" > ${new Date(Date.now() - 7 * DAY)}
      AND NOT EXISTS (SELECT 1 FROM "SignIn" o WHERE o."userId" = s."userId" AND o."result" = 'OK' AND o."createdAt" > s."createdAt")
    GROUP BY u."id", b."name" HAVING COUNT(*) >= 3 ORDER BY MAX(s."createdAt") DESC LIMIT 10`;
}
