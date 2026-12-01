import { z } from "zod";

export const createLocationSchema = z.object({
  name: z.string().min(1).max(100),
});

export const updateLocationSchema = z.object({
  name: z.string().min(1).max(100),
});

// People wanted each day, Monday first
export const staffTargetsSchema = z.object({
  staffTargets: z.array(z.number().int().min(0).max(99)).length(7),
});
