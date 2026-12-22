import client from "./client";
import type { Location, User } from "../types";

export async function listLocations(): Promise<Location[]> {
  const { data } = await client.get<Location[]>("/locations");
  return data;
}

export async function createLocation(name: string): Promise<Location> {
  const { data } = await client.post<Location>("/locations", { name });
  return data;
}

export async function updateLocation(id: string, name: string): Promise<Location> {
  const { data } = await client.patch<Location>(`/locations/${id}`, { name });
  return data;
}

export async function deleteLocation(id: string) {
  await client.delete(`/locations/${id}`);
}

export async function setStaffTargets(id: string, staffTargets: number[]) {
  const { data } = await client.put<Location>(`/locations/${id}/targets`, { staffTargets });
  return data;
}

export async function setStoreRotaLength(id: string, rotaWeeks: number | null) {
  const { data } = await client.put<{ id: string; name: string; rotaWeeks: number | null }>(`/locations/${id}/rota-length`, { rotaWeeks });
  return data;
}

// The owner's default, for stores without their own length
export async function setBusinessRotaLength(rotaWeeks: number) {
  const { data } = await client.patch<NonNullable<User["business"]>>("/business/rota-length", { rotaWeeks });
  return data;
}
