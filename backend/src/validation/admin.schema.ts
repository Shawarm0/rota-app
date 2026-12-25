import { z } from "zod";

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
