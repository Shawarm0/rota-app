import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string(),
  PORT: z.coerce.number().default(3001),
  JWT_SECRET: z.string().min(8),
  JWT_REFRESH_SECRET: z.string().min(8),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  VAPID_PUBLIC_KEY: z.string().default(""),
  VAPID_PRIVATE_KEY: z.string().default(""),
  VAPID_EMAIL: z.string().default("mailto:admin@rota.app"),
  SWAP_APPROVAL_REQUIRED: z
    .string()
    .transform((v) => v === "true")
    .default("true"),
  // "Report a problem": your Tickets site's address and Rota's key from it (Apps and keys).
  // Leave unset and the option doesn't appear.
  TICKETS_URL: z.string().url().optional(),
  TICKETS_KEY: z.string().optional(),
  // Set by Railway on everything it runs
  RAILWAY_ENVIRONMENT_ID: z.string().optional(),
  RAILWAY_GIT_COMMIT_SHA: z.string().optional(),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

export const env = envSchema.parse(process.env);
