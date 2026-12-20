import { randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export interface TokenPayload {
  userId: string;
  role: string;
  businessId: string | null;
  // The system admin who is signed in as this person, if any
  imp?: string;
}

// How long a system admin can stay signed in as someone else before it ends by itself
export const SIGN_IN_AS_HOURS = 4;

// No refresh token: when it runs out the admin goes back to their own account
export function signSignInAsToken(payload: TokenPayload & { imp: string }): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: `${SIGN_IN_AS_HOURS}h` });
}

export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: "15m" });
}

// The random id keeps tokens unique: without it, two signed for someone in the same second are identical
export function signRefreshToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, { expiresIn: "7d", jwtid: randomUUID() });
}

export function verifyAccessToken(token: string): TokenPayload & { iat?: number } {
  return jwt.verify(token, env.JWT_SECRET) as TokenPayload & { iat?: number };
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as TokenPayload;
}
