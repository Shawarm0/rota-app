import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 09:00");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-20");

// Days left out of the list are "any time"
export const weeklyAvailabilitySchema = z.object({
  days: z
    .array(
      z
        .object({
          dayOfWeek: z.number().int().min(0).max(6),
          kind: z.enum(["UNAVAILABLE", "ONLY"]),
          startTime: time.optional().nullable(),
          endTime: time.optional().nullable(),
        })
        .refine((d) => d.kind === "UNAVAILABLE" || (d.startTime && d.endTime), "Choose the hours you can work"),
    )
    .max(7),
});

export const dateAvailabilitySchema = z
  .object({
    date,
    startTime: time.optional().nullable(),
    endTime: time.optional().nullable(),
    note: z.string().trim().max(120).optional().nullable(),
  })
  .refine((d) => !d.startTime === !d.endTime, "Give both times, or neither for the whole day");

// Hourly, or a salary paid the same whatever the hours
export const payRateSchema = z.union([
  z.object({ pencePerHour: z.number().int().min(0).max(100_000), effectiveFrom: date }).strict(),
  z
    .object({ salaryPence: z.number().int().min(1).max(100_000_000), salaryPeriod: z.enum(["WEEK", "MONTH", "YEAR"]), effectiveFrom: date })
    .strict(),
]);

export const budgetSchema = z.object({
  weeklyBudgetPence: z.number().int().min(0).max(100_000_000).nullable(),
});

export const estimateSchema = z.object({
  shifts: z
    .array(z.object({ userId: z.string().nullable().optional(), date, startTime: time, endTime: time }))
    .max(2000),
  storeId: z.string().optional().nullable(),
});

export const clockInSchema = z.object({
  shiftId: z.string().optional().nullable(),
  // Where the phone is, only sent when the store needs it; used to check the distance, then dropped
  position: z
    .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100_000) })
    .optional()
    .nullable(),
});

export const clockAreaSchema = z.object({
  area: z
    .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), radiusMeters: z.number().int().min(25).max(2000) })
    .nullable(),
});

export const approveSchema = z.object({ ids: z.array(z.string()).min(1).max(500) });

export const entrySchema = z.object({
  clockIn: z.string().datetime(),
  clockOut: z.string().datetime().nullable().optional(),
  breakMinutes: z.number().int().min(0).max(24 * 60),
  note: z.string().trim().max(200).optional().nullable(),
});

export const newEntrySchema = entrySchema.extend({
  userId: z.string(),
  locationId: z.string(),
  shiftId: z.string().optional().nullable(),
});

// Leaving part-way through a shift: why, so the manager can sort out cover
export const leaveEarlySchema = z.object({
  reason: z.string().trim().min(1, "Say why you're leaving").max(200),
});
