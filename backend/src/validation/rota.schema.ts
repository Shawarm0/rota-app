import { z } from "zod";

export const createRotaSchema = z.object({
  name: z.string().optional(),
  startDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  endDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  locationId: z.string().optional(),
});

export const updateRotaSchema = z.object({
  name: z.string().optional(),
  startDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  endDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  locationId: z.string().nullable().optional(),
  // Shortening a rota deletes the shifts in the weeks taken off, so that has to be asked for
  removeShifts: z.boolean().optional(),
});

export const copyRotaSchema = z.object({
  newStartDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
});
