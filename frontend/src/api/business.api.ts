import client from "./client";
import type { ActivityEntry } from "../lib/activity";
import type { BillingStatus } from "./admin.api";

export interface BusinessSummary {
  id: string;
  name: string;
  createdAt: string;
  // Set while no one in it can sign in
  pausedAt: string | null;
  plan: string | null;
  billing: BillingStatus;
  trialEndsOn: string | null;
  paidUntil: string | null;
  locations: { id: string; name: string }[];
  users: { id: string; firstName: string; lastName: string; email: string; active: boolean }[];
  _count: { users: number };
  // People who can't sign in
  disabledCount: number;
  // When anyone in the business last used Rota; null if no one is signed in
  lastActiveAt: string | null;
}

export interface CreateBusinessInput {
  name: string;
  owner: { email: string; password: string; firstName: string; lastName: string };
  // The extras its plan includes
  features: string[];
  // Or a plan, which sets them
  planId?: string | null;
  trialEndsOn?: string | null;
  closeAfterTrial?: boolean;
}

export async function listBusinesses(): Promise<BusinessSummary[]> {
  const { data } = await client.get<BusinessSummary[]>("/businesses");
  return data;
}

export async function createBusiness(input: CreateBusinessInput) {
  const { data } = await client.post<{ id: string; name: string }>("/businesses", input);
  return data;
}

export async function setFeatures(businessId: string, features: string[]) {
  const { data } = await client.put<{ id: string; name: string; features: string[] }>(`/businesses/${businessId}/features`, { features });
  return data;
}

export async function renameBusiness(businessId: string, name: string) {
  const { data } = await client.patch<{ id: string; name: string }>(`/businesses/${businessId}`, { name });
  return data;
}

// Puts the business and everyone in it in the bin. The name must match, as a confirmation.
export async function deleteBusiness(businessId: string, name: string) {
  const { data } = await client.delete<{ name: string; people: number; stores: number; rotas: number }>(
    `/businesses/${businessId}`,
    { data: { name } },
  );
  return data;
}

// The newest entries, plus how many the business has in total
export async function listActivity(businessId: string) {
  const { data } = await client.get<{ total: number; items: ActivityEntry[] }>(`/businesses/${businessId}/activity`);
  return data;
}

// Without ids, the business's whole activity log is deleted
export async function deleteActivity(businessId: string, ids?: string[]) {
  const { data } = await client.delete<{ deleted: number }>(`/businesses/${businessId}/activity`, { data: ids ? { ids } : {} });
  return data;
}
