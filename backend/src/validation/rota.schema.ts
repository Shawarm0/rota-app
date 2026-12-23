import { z } from "zod";

export const MAX_ROTA_WEEKS = 8;
export const rotaWeeksField = z.number().int().min(1).max(MAX_ROTA_WEEKS);

export const createRotaSchema = z.object({
  name: z.string().optional(),
  startDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  endDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  locationId: z.string().optional(),
});

export const updateRotaSchema = z.object({
  name: z.string().optional(),
  // Accepted only so a change can be refused with a reason (a rota's dates are fixed)
  startDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  endDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  locationId: z.string().nullable().optional(),
});

export const copyRotaSchema = z.object({
  newStartDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
});
