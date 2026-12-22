import { z } from "zod";
import { emailField } from "../lib/email.js";

export const createBusinessSchema = z.object({
  name: z.string().trim().min(1).max(100),
  owner: z.object({
    email: emailField,
    password: z.string().min(8),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
  }),
});

export const renameBusinessSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

// The business's name, typed again to confirm the deletion. It can be empty, as older businesses may have a blank name.
export const deleteBusinessSchema = z.object({
  name: z.string().trim().max(100),
});

// Without ids, every entry for the business is deleted
export const deleteActivitySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500).optional(),
});
