import { z } from "zod";

const name = z.string().trim().min(1).max(40);
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const createCategorySchema = z.object({ name, color });

export const updateCategorySchema = z.object({ name: name.optional(), color: color.optional() });

// How many a store wants each day, Monday first; null for no numbers
export const roleNeedsSchema = z.object({
  locationId: z.string(),
  days: z.array(z.number().int().min(0).max(99)).length(7).nullable(),
});

export const personRolesSchema = z.object({
  categoryId: z.string().nullable(),
  alsoRoleIds: z.array(z.string()).max(50),
});
