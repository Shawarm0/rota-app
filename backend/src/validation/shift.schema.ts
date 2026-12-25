import { z } from "zod";

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const createShiftSchema = z.object({
  userId: z.string().optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(timeRegex, "Must be HH:MM format"),
  endTime: z.string().regex(timeRegex, "Must be HH:MM format"),
  location: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  // The role it's for; null for the person's main one, or none
  categoryId: z.string().optional().nullable(),
  status: z.enum(["ASSIGNED", "ADDITIONAL", "AVAILABLE"]).optional(),
});

export const updateShiftSchema = createShiftSchema.partial();

export const bulkCreateShiftsSchema = z.object({
  shifts: z.array(createShiftSchema).min(1),
});

export const createAdditionalShiftSchema = createShiftSchema.omit({ status: true }).extend({
  // Ask staff to cover an open (unassigned) shift as soon as it's created
  requestCover: z.boolean().optional(),
});

export const syncShiftsSchema = z.object({
  shifts: z.array(createShiftSchema),
  basedOn: z.array(z.string()).optional(),
});
