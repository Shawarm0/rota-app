import client from "./client";
import type { JobRole, User } from "../types";

// Roles people do. The server still calls them categories.
export async function listRoles(): Promise<JobRole[]> {
  const { data } = await client.get<JobRole[]>("/categories");
  return data;
}

export async function createRole(input: { name: string; color: string }): Promise<JobRole> {
  const { data } = await client.post<JobRole>("/categories", input);
  return data;
}

export async function updateRole(id: string, input: { name?: string; color?: string }): Promise<JobRole> {
  const { data } = await client.patch<JobRole>(`/categories/${id}`, input);
  return data;
}

export async function deleteRole(id: string) {
  await client.delete(`/categories/${id}`);
}

// How many of a role a store wants each day, Monday first; null for no numbers
export async function setNeeds(id: string, locationId: string, days: number[] | null) {
  await client.put(`/categories/${id}/needs`, { locationId, days });
}

export async function setPersonRoles(userId: string, categoryId: string | null, alsoRoleIds: string[]) {
  const { data } = await client.put<Pick<User, "id" | "categoryId" | "category" | "alsoRoles">>(`/categories/people/${userId}`, { categoryId, alsoRoleIds });
  return data;
}
