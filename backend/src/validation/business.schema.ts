import { z } from "zod";
import { emailField } from "../lib/email.js";
import { FEATURES } from "../lib/features.js";

const features = z.array(z.enum(FEATURES)).max(FEATURES.length);

export const createBusinessSchema = z.object({
  name: z.string().trim().min(1).max(100),
  owner: z.object({
    email: emailField,
    password: z.string().min(8),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
  }),
  // The extras its plan includes
  features: features.default([]),
  // Or a plan, which sets them, and maybe a trial
  planId: z.string().nullable().optional(),
  trialEndsOn: z.string().date().nullable().optional(),
  closeAfterTrial: z.boolean().optional(),
});

export const businessFeaturesSchema = z.object({ features });

export const renameBusinessSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

// The business's name, typed again to confirm the deletion. It can be empty, as older businesses may have a blank name.
export const deleteBusinessSchema = z.object({
  name: z.string().trim().max(100),
});

// Without ids, every entry for the business is deleted
export const deleteActivitySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500).optional(),
});
