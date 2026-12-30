import { Prisma } from "@prisma/client";
import prisma from "../lib/db.js";
import { AppError, ConflictError, NotFoundError } from "../lib/errors.js";
import { BILLING, billingOf, today } from "../lib/billing.js";
import { withNeeded } from "../lib/features.js";

// The plans a system admin sells, who's on them, and who has paid

export interface PlanInput {
  name: string;
  pricePence: number;
  yearly: boolean;
  features: string[];
  maxPeople: number | null;
}

export async function listPlans() {
  const plans = await prisma.plan.findMany({ orderBy: [{ pricePence: "asc" }, { name: "asc" }], include: { _count: { select: { businesses: { where: { deletedAt: null } } } } } });
  return plans.map(({ _count, ...p }) => ({ ...p, businesses: _count.businesses }));
}

const tidy = (p: PlanInput) => ({ ...p, name: p.name.trim(), features: withNeeded(p.features) });
const sameName = (err: unknown) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new ConflictError("There's already a plan with that name");
  throw err;
};

export async function createPlan(input: PlanInput) {
  return prisma.plan.create({ data: tidy(input) }).catch(sameName);
}

// Businesses on it get what it now includes straight away, along with any extras of their own
export async function updatePlan(id: string, input: PlanInput) {
  if (!(await prisma.plan.findUnique({ where: { id } }))) throw new NotFoundError("Plan");
  return prisma
    .$transaction(async (tx) => {
      const plan = await tx.plan.update({ where: { id }, data: tidy(input) });
      const on = await tx.business.findMany({ where: { planId: id, deletedAt: undefined }, select: { id: true, extraFeatures: true } });
      for (const b of on) await tx.business.update({ where: { id: b.id }, data: { features: together(plan.features, b.extraFeatures) } });
      return plan;
    })
    .catch(sameName);
}

export async function deletePlan(id: string) {
  const plan = await prisma.plan.findUnique({ where: { id }, include: { businesses: { select: { name: true, deletedAt: true } } } });
  if (!plan) throw new NotFoundError("Plan");
  const live = plan.businesses.filter((b) => !b.deletedAt);
  if (live.length) throw new AppError(400, `Move ${live.length === 1 ? live[0].name : `its ${live.length} businesses`} to another plan first`);
  if (plan.businesses.length) throw new AppError(400, `${plan.businesses[0].name} is on it, and is in the bin. Delete that for good first.`);
  await prisma.plan.delete({ where: { id } });
  return plan;
}

const together = (plan: string[], extra: string[]) => withNeeded([...plan, ...extra]);

export interface BusinessPlanInput {
  planId: string | null;
  customPricePence: number | null;
  // "2027-01-31", the last day; null for no trial
  trialEndsOn: string | null;
  closeAfterTrial: boolean;
}

export async function setBusinessPlan(businessId: string, input: BusinessPlanInput) {
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { name: true, features: true, extraFeatures: true, planId: true } });
  if (!business) throw new NotFoundError("Business");
  if (!input.planId) {
    // Off a plan, they keep what they have, now set by hand
    await prisma.business.update({ where: { id: businessId }, data: { planId: null, extraFeatures: [], customPricePence: null, trialEndsOn: null, closeAfterTrial: false } });
    return { name: business.name, plan: null };
  }
  const plan = await prisma.plan.findUnique({ where: { id: input.planId } });
  if (!plan) throw new NotFoundError("Plan");
  // Moving on to a first plan starts with just what it includes; extras are added afterwards, on purpose
  const extraFeatures = business.planId ? business.extraFeatures : [];
  await prisma.business.update({
    where: { id: businessId },
    data: {
      planId: plan.id,
      extraFeatures,
      features: together(plan.features, extraFeatures),
      customPricePence: input.customPricePence === plan.pricePence ? null : input.customPricePence,
      trialEndsOn: input.trialEndsOn ? new Date(input.trialEndsOn) : null,
      closeAfterTrial: !!input.trialEndsOn && input.closeAfterTrial,
    },
  });
  return { name: business.name, plan: plan.name };
}

// What a business has beyond its plan (all of it, without one). The plan's own can't be switched off one by one.
export async function setFeatures(businessId: string, wanted: string[]) {
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { plan: { select: { features: true } } } });
  if (!business) throw new NotFoundError("Business");
  const planned = business.plan?.features ?? [];
  const extraFeatures = business.plan ? withNeeded(wanted).filter((f) => !planned.includes(f)) : [];
  return prisma.business.update({
    where: { id: businessId },
    data: { features: together(planned, business.plan ? extraFeatures : wanted), extraFeatures },
    select: { id: true, name: true, features: true },
  });
}

// Whether the plan has room for one more person who can sign in
export async function assertRoom(businessId: string | null | undefined, adding = 1) {
  if (!businessId) return;
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { plan: { select: { name: true, maxPeople: true } } } });
  const max = business?.plan?.maxPeople;
  if (!max) return;
  const people = await prisma.user.count({ where: { businessId, active: true } });
  if (people + adding > max) {
    throw new AppError(403, `The ${business.plan!.name} plan covers ${max} ${max === 1 ? "person" : "people"}, and ${people === 1 ? "1 is" : `${people} are`} using it. Deactivate someone, or move to a bigger plan.`, "PLAN_FULL");
  }
}

// ---------- Payments

export async function addPayment(businessId: string, input: { amountPence: number; paidOn: string; paidUntil: string; note?: string }) {
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { name: true, paidUntil: true, planId: true } });
  if (!business) throw new NotFoundError("Business");
  if (!business.planId) throw new AppError(400, "Pick a plan for them first");
  const paidUntil = new Date(input.paidUntil);
  const [payment] = await prisma.$transaction([
    prisma.payment.create({
      data: { businessId, businessName: business.name, amountPence: input.amountPence, paidOn: new Date(input.paidOn), paidUntil, previousPaidUntil: business.paidUntil, note: input.note || null },
    }),
    prisma.business.update({ where: { id: businessId }, data: { paidUntil } }),
  ]);
  return payment;
}

// Undoes a payment marked by mistake. Only the latest, so the dates before it stay right.
export async function deletePayment(id: string) {
  const payment = await prisma.payment.findUnique({ where: { id } });
  if (!payment) throw new NotFoundError("Payment");
  if (payment.businessId) {
    const latest = await prisma.payment.findFirst({ where: { businessId: payment.businessId }, orderBy: { createdAt: "desc" }, select: { id: true } });
    if (latest?.id !== id) throw new AppError(400, "Remove the newest payment first");
    await prisma.business.update({ where: { id: payment.businessId }, data: { paidUntil: payment.previousPaidUntil } });
  }
  await prisma.payment.delete({ where: { id } });
  return payment;
}

export async function businessBilling(businessId: string) {
  const [business, payments] = await Promise.all([
    prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { ...BILLING, extraFeatures: true } }),
    prisma.payment.findMany({ where: { businessId }, orderBy: { createdAt: "desc" }, take: 24 }),
  ]);
  return {
    ...billingOf(business),
    plan: business.plan,
    customPricePence: business.customPricePence,
    closeAfterTrial: business.closeAfterTrial,
    payments,
  };
}

// ---------- Money coming in

export async function money() {
  const now = today();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [businesses, received] = await Promise.all([
    prisma.business.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, ...BILLING } }),
    prisma.payment.aggregate({ where: { paidOn: { gte: monthStart } }, _sum: { amountPence: true }, _count: { _all: true } }),
  ]);
  const rows = businesses.map((b) => ({ id: b.id, name: b.name, pausedAt: b.pausedAt, plan: b.plan?.name ?? null, ...billingOf(b) }));
  const sum = (list: typeof rows) => list.reduce((n, b) => n + b.monthlyPence, 0);
  const of = (...statuses: string[]) => rows.filter((b) => !b.pausedAt && statuses.includes(b.status));
  return {
    // From those who pay: a trial, or a first payment that hasn't come, isn't income yet
    monthlyPence: sum(of("PAID", "OVERDUE")),
    paying: of("PAID", "OVERDUE").length,
    receivedPence: received._sum.amountPence ?? 0,
    payments: received._count._all,
    trialPence: sum(of("TRIAL")),
    trials: of("TRIAL").length,
    noPlan: of("NONE").length,
    businesses: rows,
  };
}
