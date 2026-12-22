import { z } from "zod";
import { emailField } from "../lib/email.js";

export const loginSchema = z.object({
  // Capitals are kept for now: an older account may be saved with them
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  email: emailField,
});
