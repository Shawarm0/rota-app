import type { Billing, SetupStep } from "../api/admin.api";
import { pounds, poundsExact } from "./money";

// How plans and payments read on the admin's screens

// "£20 a month", "£12.50 a month", "Free"
export const priceText = (p: { pricePence: number; yearly: boolean }) => (p.pricePence ? `${money(p.pricePence)} a ${p.yearly ? "year" : "month"}` : "Free");
export const money = (pence: number) => (pence % 100 ? poundsExact(pence) : pounds(pence));

export const dayOf = (iso: string) => iso.slice(0, 10);
export const dateText = (iso: string) => {
  const d = new Date(`${dayOf(iso)}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(d.getUTCFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
};
const daysTo = (iso: string) => Math.round((Date.parse(dayOf(iso)) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000);
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export function billingTag(b: Pick<Billing, "status">): { label: string; tone: "gray" | "ok" | "warn" | "bad" | "iris" } {
  switch (b.status) {
    case "PAID":
      return { label: "Paid", tone: "ok" };
    case "OVERDUE":
      return { label: "Overdue", tone: "bad" };
    case "TRIAL":
      return { label: "Trial", tone: "iris" };
    case "TRIAL_ENDED":
      return { label: "Trial over", tone: "warn" };
    case "UNPAID":
      return { label: "Not paid yet", tone: "warn" };
    case "FREE":
      return { label: "Free", tone: "gray" };
    default:
      return { label: "No plan", tone: "gray" };
  }
}

// The date that matters now: "3 days late", "trial ends in 5 days, 30 Dec"
export function billingLine(b: Pick<Billing, "status" | "trialEndsOn" | "paidUntil">) {
  if (b.status === "PAID" && b.paidUntil) return `Paid until ${dateText(b.paidUntil)}`;
  if (b.status === "OVERDUE" && b.paidUntil) return `${days(-daysTo(b.paidUntil))} late, was paid until ${dateText(b.paidUntil)}`;
  if (b.status === "TRIAL" && b.trialEndsOn) {
    const left = daysTo(b.trialEndsOn);
    return left <= 0 ? "Trial ends today" : `Trial ends in ${days(left)}, ${dateText(b.trialEndsOn)}`;
  }
  if (b.status === "TRIAL_ENDED" && b.trialEndsOn) return `Trial ended ${dateText(b.trialEndsOn)}, not paid`;
  if (b.status === "UNPAID") return "Hasn't paid yet";
  if (b.status === "FREE") return "Nothing to pay";
  return "Pick a plan to keep track of payments";
}

export const SETUP: { id: SetupStep; label: string; next: string }[] = [
  { id: "ownerIn", label: "Owner signed in", next: "the owner to sign in" },
  { id: "store", label: "Added a store", next: "a store" },
  { id: "staff", label: "Added staff", next: "staff" },
  { id: "staffIn", label: "Staff signed in", next: "staff to sign in" },
  { id: "rota", label: "Made a rota", next: "a rota" },
  { id: "published", label: "Published a rota", next: "a published rota" },
];
