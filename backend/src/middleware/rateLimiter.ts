import { Request } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { deviceName, noteTooMany } from "../services/signIn.service.js";

// Every request reaches the app through Railway's proxy, so req.ip would be the proxy's address and everyone would
// share one limit. Railway puts the visitor's own address in X-Real-IP. Anywhere else that header can't be trusted.
const clientIp = (req: Request) => (env.RAILWAY_ENVIRONMENT_ID && req.get("x-real-ip")) || req.ip || "unknown";

// Per address, so it has to fit a whole shop on one Wi-Fi: someone with the app open makes about 100 requests in 15 minutes
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 2000,
  keyGenerator: clientIp,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "RATE_LIMIT" } },
});

// Only failed sign-ins count, so staff starting a shift together don't block each other
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: clientIp,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) => {
    void noteTooMany((req.body as { email?: unknown })?.email, deviceName(req.get("user-agent")));
    res.status(429).json({ error: { message: "Too many login attempts, please try again later", code: "RATE_LIMIT" } });
  },
});

export const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: clientIp,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { message: "Too many requests, please try again later", code: "RATE_LIMIT" } },
});
