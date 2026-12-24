import client from "./client";
import { API_URL } from "../lib/constants";

// Profile pictures: who has one, and their own to set or remove

export async function list() {
  const { data } = await client.get<{ userId: string; key: string }[]>("/photos");
  return data;
}

// A data URL of a small square image
export async function setMine(image: string) {
  const { data } = await client.put<{ userId: string; key: string }>("/photos/me", { image });
  return data;
}

export async function removeMine() {
  await client.delete("/photos/me");
}

// Owners and admins: take down someone's picture
export async function removeFor(userId: string) {
  const { data } = await client.delete<{ removed: boolean }>(`/photos/${userId}`);
  return data;
}

// "?v=2": browsers kept the unreadable pictures the server once sent for a year, so ask under a new address
export const photoUrl = (key: string) => `${API_URL}/api/v1/photos/file/${key}?v=2`;
