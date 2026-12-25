import prisma from "../lib/db.js";
import { NotFoundError } from "../lib/errors.js";
import { today } from "../lib/billing.js";

// Messages across the top of the app, and closing Rota while it's being worked on

const HOUR = 3_600_000;
export const MAINTENANCE_TEXT = "We're working on Rota. It'll be back soon.";

interface Closure {
  message: string | null;
  startsAt: Date;
  endsAt: Date | null;
}

// Checked on every request, so it's remembered for a few seconds
let closure: { value: Closure | null; at: number } | null = null;
async function currentClosure(): Promise<Closure | null> {
  if (!closure || Date.now() - closure.at > 5000) closure = { value: await prisma.closure.findUnique({ where: { id: "rota" }, select: { message: true, startsAt: true, endsAt: true } }), at: Date.now() };
  const c = closure.value;
  // One that's over is as good as none
  return c && (!c.endsAt || c.endsAt > new Date()) ? c : null;
}

export async function closedNow() {
  const c = await currentClosure();
  return c && c.startsAt <= new Date() ? c : null;
}

export async function setClosure(input: { message: string | null; startsAt: string | null; endsAt: string | null } | null) {
  if (!input) await prisma.closure.deleteMany();
  else {
    const data = { message: input.message, startsAt: input.startsAt ? new Date(input.startsAt) : new Date(), endsAt: input.endsAt ? new Date(input.endsAt) : null };
    await prisma.closure.upsert({ where: { id: "rota" }, create: { id: "rota", ...data }, update: data });
  }
  closure = null;
}

// ---------- Banners

export interface BannerInput {
  message: string;
  tone: "info" | "warn";
  businessId: string | null;
  startsAt: string | null;
  endsAt: string | null;
}
const fields = (b: BannerInput) => ({ message: b.message, tone: b.tone, businessId: b.businessId, startsAt: b.startsAt ? new Date(b.startsAt) : new Date(), endsAt: b.endsAt ? new Date(b.endsAt) : null });

export async function adminStatus() {
  const [banners, closing] = await Promise.all([
    prisma.banner.findMany({ orderBy: { startsAt: "desc" }, take: 50, include: { business: { select: { id: true, name: true } } } }),
    currentClosure(),
  ]);
  return { banners, closure: closing };
}

export const createBanner = (b: BannerInput) => prisma.banner.create({ data: fields(b) });
export async function updateBanner(id: string, b: BannerInput) {
  if (!(await prisma.banner.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundError("Banner");
  return prisma.banner.update({ where: { id }, data: fields(b) });
}
export async function deleteBanner(id: string) {
  await prisma.banner.deleteMany({ where: { id } });
}

// What one person's app should show across the top now
export async function bannersFor(user: { role: string; businessId: string | null }) {
  const now = new Date();
  const [banners, c, business] = await Promise.all([
    user.role === "SYSTEM_ADMIN"
      ? []
      : prisma.banner.findMany({
          where: { startsAt: { lte: now }, AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, { OR: [{ businessId: null }, { businessId: user.businessId }] }] },
          orderBy: { startsAt: "desc" },
          take: 3,
          select: { id: true, message: true, tone: true },
        }),
    currentClosure(),
    // The owner of a business that will close after its trial hears about it in the last week
    user.role === "OWNER" && user.businessId
      ? prisma.business.findUnique({ where: { id: user.businessId }, select: { closeAfterTrial: true, trialEndsOn: true, paidUntil: true } })
      : null,
  ]);
  const out: { id: string; message?: string; tone: string; kind: "message" | "closing" | "trial"; at?: Date; until?: Date | null }[] = banners.map((b) => ({ ...b, kind: "message" as const }));
  if (c && (c.startsAt.getTime() - now.getTime() < 24 * HOUR || user.role === "SYSTEM_ADMIN")) out.unshift({ id: `closing-${c.startsAt.getTime()}`, kind: "closing", tone: "warn", at: c.startsAt, until: c.endsAt });
  if (business?.closeAfterTrial && business.trialEndsOn && !business.paidUntil && business.trialEndsOn.getTime() - today().getTime() <= 7 * 24 * HOUR) {
    out.unshift({ id: `trial-${business.trialEndsOn.getTime()}`, kind: "trial", tone: "warn", at: business.trialEndsOn });
  }
  return out;
}
