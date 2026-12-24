import { z } from "zod";
import { emailField } from "../lib/email.js";

export const createUserSchema = z.object({
  email: emailField,
  password: z.string().min(8),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  role: z.enum(["SYSTEM_ADMIN", "OWNER", "MANAGER", "EMPLOYEE"]),
  businessId: z.string().optional(),
  locationId: z.string().optional(),
  categoryId: z.string().optional(),
});

export const updateUserSchema = z.object({
  firstName: z.string().min(1).max(100).optional(),
  lastName: z.string().min(1).max(100).optional(),
  email: emailField.optional(),
  locationId: z.string().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  isAssistantManager: z.boolean().optional(),
  role: z.enum(["MANAGER", "EMPLOYEE"]).optional(),
  // Other stores the owner lets a store manager see, and whether they can edit them
  storeAccess: z.array(z.object({ locationId: z.string(), canEdit: z.boolean() })).optional(),
  // Other stores this person also works at, so those stores can schedule them
  workStoreIds: z.array(z.string()).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export const deleteOwnAccountSchema = z.object({
  password: z.string().min(1).max(200),
  // Only for a business's only owner, whose business goes too
  businessName: z.string().trim().max(100).optional(),
});

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8),
});

// What anyone can change about themselves
export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[+\d\s()-]*$/, "Use digits, spaces and + only")
    .nullable()
    .optional(),
  mutedAlerts: z.array(z.enum(["ROTA", "COVER", "SWAP", "HOLIDAY", "STAFF", "ACCOUNT"])).max(6).optional(),
  // Their sidebar: pages (by path) in order, pages hidden, and their own categories (a blank label is a category
  // with no heading). null puts it back to normal.
  navLayout: z
    .object({
      order: z.array(z.string().regex(/^\/[a-z0-9/-]*$/).max(80)).max(60),
      hidden: z.array(z.string().regex(/^\/[a-z0-9/-]*$/).max(80)).max(60),
      groups: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z0-9-]{1,40}$/),
            label: z.string().trim().max(30),
            items: z.array(z.string().regex(/^\/[a-z0-9/-]*$/).max(80)).max(60),
          }),
        )
        .max(20)
        .optional(),
    })
    .strict()
    .nullable()
    .optional(),
});
