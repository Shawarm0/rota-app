import client from "./client";
import type { AuthResponse, User } from "../types";

// Signs in, or for someone with two-step sign-in on, gives a ticket to send with their code
export type LoginResult = AuthResponse | { needsCode: true; ticket: string };

export async function login(email: string, password: string): Promise<LoginResult> {
  const { data } = await client.post<LoginResult>("/auth/login", { email, password });
  return data;
}

export async function loginWithCode(ticket: string, code: string): Promise<AuthResponse> {
  const { data } = await client.post<AuthResponse>("/auth/login/code", { ticket, code });
  return data;
}

// Two-step sign-in on your own account
export async function startTwoStep(password: string) {
  const { data } = await client.post<{ key: string; uri: string }>("/auth/two-step", { password });
  return data;
}
export async function confirmTwoStep(code: string) {
  const { data } = await client.post<{ recoveryCodes: string[] }>("/auth/two-step/confirm", { code });
  return data;
}
export async function turnOffTwoStep(password: string) {
  await client.post("/auth/two-step/off", { password });
}

// Whether Rota is open to everyone, or closed while it's worked on
export async function getOpen() {
  const { data } = await client.get<{ open: boolean; message?: string; until?: string | null }>("/auth/open");
  return data;
}

export interface TopBanner {
  id: string;
  kind: "message" | "closing" | "trial";
  tone: "info" | "warn";
  message?: string;
  at?: string;
  until?: string | null;
}
export async function getBanners() {
  const { data } = await client.get<TopBanner[]>("/auth/banners");
  return data;
}

export async function refreshTokens(refreshToken: string) {
  const { data } = await client.post<{ accessToken: string; refreshToken: string }>("/auth/refresh", { refreshToken });
  return data;
}

export async function logout(refreshToken: string) {
  await client.post("/auth/logout", { refreshToken });
}

export async function getMe(): Promise<User> {
  const { data } = await client.get<User>("/auth/me");
  return data;
}

// Asks their manager to set a new password; the answer is the same whether or not the account exists
export async function forgotPassword(email: string): Promise<{ message: string }> {
  const { data } = await client.post<{ message: string }>("/auth/forgot-password", { email });
  return data;
}
