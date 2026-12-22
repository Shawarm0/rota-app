import client from "./client";
import type { HolidayRequest } from "../types";

export async function requestHoliday(input: { date: string; days?: number; shiftId?: string; reason?: string }): Promise<HolidayRequest[]> {
  const { data } = await client.post<HolidayRequest[]>("/holidays", input);
  return data;
}

export async function listHolidayRequests(status?: string): Promise<HolidayRequest[]> {
  const { data } = await client.get<HolidayRequest[]>("/holidays", { params: { status } });
  return data;
}

// Every day of one booking together, so the person hears once
export async function decideBooking(ids: string[], status: "APPROVED" | "REJECTED", reason?: string): Promise<{ count: number; workedShifts: number }> {
  const { data } = await client.post("/holidays/decide", { ids, status, reason });
  return data;
}

export async function approveHoliday(id: string) {
  const { data } = await client.post(`/holidays/${id}/approve`);
  return data;
}

export async function rejectHoliday(id: string, reason?: string) {
  const { data } = await client.post(`/holidays/${id}/reject`, { reason });
  return data;
}

export async function cancelHoliday(id: string) {
  const { data } = await client.post(`/holidays/${id}/cancel`);
  return data;
}

export async function updateHoliday(id: string, input: { date?: string; reason?: string | null; status?: string; declineReason?: string }): Promise<HolidayRequest> {
  const { data } = await client.patch<HolidayRequest>(`/holidays/${id}`, input);
  return data;
}

export async function deleteHoliday(id: string) {
  await client.delete(`/holidays/${id}`);
}

export async function getApprovedHolidays(from?: string, to?: string): Promise<HolidayRequest[]> {
  const { data } = await client.get<HolidayRequest[]>("/holidays/approved", { params: { from, to } });
  return data;
}
