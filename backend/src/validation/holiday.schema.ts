import { z } from "zod";

export const createHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.number().int().min(1).max(28).optional(),
  shiftId: z.string().optional().nullable(),
  reason: z.string().optional().nullable(),
});

export const updateHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reason: z.string().nullable().optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  // Told to the person when it's declined
  declineReason: z.string().trim().max(200).optional(),
});

export const decideBookingSchema = z.object({
  ids: z.array(z.string()).min(1).max(60),
  status: z.enum(["APPROVED", "REJECTED"]),
  reason: z.string().trim().max(200).optional(),
});

export const rejectHolidaySchema = z.object({
  reason: z.string().optional(),
});
