import { z } from "zod";
import { rotaWeeksField } from "./rota.schema.js";

export const createLocationSchema = z.object({
  name: z.string().min(1).max(100),
});

export const updateLocationSchema = z.object({
  name: z.string().min(1).max(100),
});

// How many weeks this store's new rotas cover; null uses the business's length
export const storeRotaLengthSchema = z.object({
  rotaWeeks: rotaWeeksField.nullable(),
});

// People wanted each day, Monday first
export const staffTargetsSchema = z.object({
  staffTargets: z.array(z.number().int().min(0).max(99)).length(7),
});
