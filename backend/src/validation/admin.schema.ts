import { z } from "zod";
import { FEATURES } from "../lib/features.js";

export const storeNameSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export const setRoleSchema = z.object({
  role: z.enum(["OWNER", "MANAGER", "EMPLOYEE"]),
  locationId: z.string().nullable().optional(),
  isAssistantManager: z.boolean().optional(),
});

const audience = {
  businessId: z.string().optional(),
  locationId: z.string().optional(),
  roles: z.array(z.enum(["OWNER", "MANAGER", "EMPLOYEE"])).optional(),
};

export const audienceSchema = z.object(audience);

export const announceSchema = z.object({
  ...audience,
  // People picked by hand, instead of a group
  userIds: z.array(z.string()).min(1).max(1000).optional(),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(500),
});

export const cleanUpSchema = z.object({
  what: z.enum(["sessions", "notifications"]),
});

export const pauseSchema = z.object({ paused: z.boolean() });

export const notesSchema = z.object({ notes: z.string().trim().max(4000) });

export const bulkSchema = z.object({
  ids: z.array(z.string()).min(1).max(1000),
  action: z.enum(["deactivate", "reactivate", "sign-out"]),
});

const pence = z.number().int().min(0).max(100_000_000);

export const planSchema = z.object({
  name: z.string().trim().min(1).max(40),
  pricePence: pence,
  yearly: z.boolean(),
  features: z.array(z.enum(FEATURES)).max(FEATURES.length),
  maxPeople: z.number().int().min(1).max(100_000).nullable(),
});

export const businessPlanSchema = z.object({
  planId: z.string().nullable(),
  customPricePence: pence.nullable(),
  trialEndsOn: z.string().date().nullable(),
  closeAfterTrial: z.boolean(),
});

export const paymentSchema = z.object({
  amountPence: pence.min(1),
  paidOn: z.string().date(),
  paidUntil: z.string().date(),
  note: z.string().trim().max(200).optional(),
});

const starts = z.string().datetime().nullable();
const endsAfter = (b: { startsAt: string | null; endsAt: string | null }) => !b.endsAt || new Date(b.endsAt) > (b.startsAt ? new Date(b.startsAt) : new Date());

export const bannerSchema = z
  .object({ message: z.string().trim().min(1).max(200), tone: z.enum(["info", "warn"]), businessId: z.string().nullable(), startsAt: starts, endsAt: starts })
  .refine(endsAfter, { message: "It needs to end after it starts", path: ["endsAt"] });

export const closureSchema = z.object({
  closure: z
    .object({ message: z.string().trim().max(200).nullable(), startsAt: starts, endsAt: starts })
    .refine(endsAfter, { message: "It needs to open again after it closes", path: ["endsAt"] })
    .nullable(),
});
