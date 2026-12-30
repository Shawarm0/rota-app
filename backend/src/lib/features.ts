import type { Request } from "express";

// The extras a business's plan can include, beyond rotas, staff, holidays and cover. The system admin
// switches them on per business. Turning one off hides it and stops its requests, but keeps its data.
// The words people see for each are in the frontend's lib/features.ts.
export const FEATURES = ["ROLES", "TIMESHEETS", "CLOCKING", "WAGES", "AVAILABILITY", "REPORTS", "MULTI_STORE"] as const;
export type Feature = (typeof FEATURES)[number];

export const NAMES: Record<Feature, string> = {
  ROLES: "roles",
  TIMESHEETS: "timesheets",
  CLOCKING: "clocking in",
  WAGES: "wage costs",
  AVAILABILITY: "staff availability",
  REPORTS: "reports",
  MULTI_STORE: "more than one store",
};

// Clocked hours are checked and paid from timesheets, so clocking in always brings them along
export const withNeeded = (features: string[]) => [...new Set([...features, ...(features.includes("CLOCKING") ? ["TIMESHEETS"] : [])])];

// Whether the signed-in person's business has any of these. System admins aren't on a plan.
export const hasFeature = (req: Request, ...anyOf: Feature[]) =>
  req.user?.role === "SYSTEM_ADMIN" || anyOf.some((f) => req.user?.features.includes(f));
