import type { Prisma } from "@prisma/client";

// Where a business stands with its plan, trial and payments. Days are whole UTC days, both ends included.

const DAY = 86_400_000;

export function today() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// What decides whether a business is closed; ask for these wherever that's checked
export const CLOSED = { pausedAt: true, trialEndsOn: true, closeAfterTrial: true, paidUntil: true } satisfies Prisma.BusinessSelect;
interface Closable {
  pausedAt: Date | null;
  trialEndsOn: Date | null;
  closeAfterTrial: boolean;
  paidUntil: Date | null;
}

// Paused by the admin, or its trial ended and it was set to close by itself. Null while it's open.
export function closedBecause(b: Closable | null | undefined): "PAUSED" | "TRIAL" | null {
  if (!b) return null;
  if (b.pausedAt) return "PAUSED";
  if (b.closeAfterTrial && b.trialEndsOn && b.trialEndsOn < today() && !b.paidUntil) return "TRIAL";
  return null;
}

export const CLOSED_TEXT = {
  PAUSED: "Your business's Rota account is paused, so no one can sign in for now. Nothing has been deleted.",
  TRIAL: "Your business's Rota trial has ended. Nothing has been deleted: get in touch to carry on.",
};

export const BILLING = {
  ...CLOSED,
  customPricePence: true,
  plan: { select: { id: true, name: true, pricePence: true, yearly: true, maxPeople: true, features: true } },
} satisfies Prisma.BusinessSelect;
type Billable = Closable & { customPricePence: number | null; plan: { id: string; name: string; pricePence: number; yearly: boolean; maxPeople: number | null; features: string[] } | null };

export type BillingStatus = "NONE" | "FREE" | "TRIAL" | "TRIAL_ENDED" | "UNPAID" | "PAID" | "OVERDUE";

export function billingOf(b: Billable) {
  const now = today();
  const pricePence = b.customPricePence ?? b.plan?.pricePence ?? 0;
  const status: BillingStatus = !b.plan
    ? "NONE"
    : !pricePence
      ? "FREE"
      : b.paidUntil
        ? b.paidUntil >= now
          ? "PAID"
          : "OVERDUE"
        : b.trialEndsOn
          ? b.trialEndsOn >= now
            ? "TRIAL"
            : "TRIAL_ENDED"
          : "UNPAID";
  return {
    status,
    pricePence,
    yearly: b.plan?.yearly ?? false,
    // What it's worth a month, however it pays
    monthlyPence: b.plan?.yearly ? Math.round(pricePence / 12) : pricePence,
    trialEndsOn: b.trialEndsOn,
    paidUntil: b.paidUntil,
    // The day the next payment would cover up to
    nextPaidUntil: b.plan ? addPeriod(b.paidUntil ?? (b.trialEndsOn && b.trialEndsOn >= now ? b.trialEndsOn : new Date(now.getTime() - DAY)), b.plan.yearly) : null,
  };
}

// A month or a year on: 31 January becomes 28 February, never March
export function addPeriod(from: Date, yearly: boolean) {
  const months = from.getUTCMonth() + (yearly ? 12 : 1);
  const lastDay = new Date(Date.UTC(from.getUTCFullYear(), months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(from.getUTCFullYear(), months, Math.min(from.getUTCDate(), lastDay)));
}
