import client from "./client";
import type { User, NavLayout } from "../types";

export async function listUsers(role?: string): Promise<User[]> {
  const { data } = await client.get<User[]>("/users", { params: { role } });
  return data;
}

export async function getUser(id: string): Promise<User> {
  const { data } = await client.get<User>(`/users/${id}`);
  return data;
}

export async function createUser(input: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role: "SYSTEM_ADMIN" | "OWNER" | "MANAGER" | "EMPLOYEE";
  businessId?: string;
  locationId?: string;
  categoryId?: string;
}): Promise<User> {
  const { data } = await client.post<User>("/users", input);
  return data;
}

export async function updateUser(id: string, input: Partial<Pick<User, "firstName" | "lastName" | "email" | "locationId" | "categoryId" | "isAssistantManager">>): Promise<User> {
  const { data } = await client.patch<User>(`/users/${id}`, input);
  return data;
}

export async function disableUser(id: string) {
  const { data } = await client.post(`/users/${id}/disable`);
  return data;
}

export async function enableUser(id: string) {
  const { data } = await client.post(`/users/${id}/enable`);
  return data;
}

// System admins: end every session they have, so each device has to sign in again
export async function signOutEverywhere(id: string) {
  const { data } = await client.post<{ sessions: number }>(`/users/${id}/sign-out`);
  return data;
}

export async function resetPassword(id: string, newPassword: string) {
  const { data } = await client.post(`/users/${id}/reset-password`, { newPassword });
  return data;
}

export async function deleteUser(id: string) {
  await client.delete(`/users/${id}`);
}

// What deleting your own account would do: a business's only owner deletes the business too
export interface AccountDeletionInfo {
  allowed: boolean;
  closesBusiness: boolean;
  businessName: string | null;
  otherPeople: number;
}

export async function accountDeletionInfo(): Promise<AccountDeletionInfo> {
  const { data } = await client.get("/users/me/deletion");
  return data;
}

export async function deleteOwnAccount(input: { password: string; businessName?: string }): Promise<{ closedBusiness: boolean }> {
  const { data } = await client.delete("/users/me", { data: input });
  return data;
}

export async function changePassword(currentPassword: string, newPassword: string) {
  const { data } = await client.post("/users/change-password", { currentPassword, newPassword });
  return data;
}

export async function updateProfile(input: {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  mutedAlerts?: string[];
  navLayout?: NavLayout | null;
}) {
  const { data } = await client.patch<Pick<User, "id" | "firstName" | "lastName" | "phone" | "mutedAlerts" | "navLayout">>("/users/me", input);
  return data;
}

export async function enableCalendarFeed(): Promise<{ calendarToken: string }> {
  const { data } = await client.post<{ calendarToken: string }>("/users/me/calendar-feed");
  return data;
}

export async function disableCalendarFeed() {
  await client.delete("/users/me/calendar-feed");
}
