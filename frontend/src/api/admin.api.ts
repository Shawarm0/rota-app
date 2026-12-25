import client from "./client";
import type { User } from "../types";
import type { ActivityEntry } from "../lib/activity";

// System admin only: every business, person and setting

type Role = "OWNER" | "MANAGER" | "EMPLOYEE";

export interface AdminActivityEntry extends ActivityEntry {
  user: ActivityEntry["user"] & { id: string; role: string; business: { id: string; name: string } | null };
  // The admin who did it while signed in as this person
  impersonatedBy: { id: string; firstName: string; lastName: string } | null;
}

export interface AdminOverview {
  businesses: number;
  stores: number;
  people: number;
  owners: number;
  managers: number;
  employees: number;
  admins: number;
  deactivated: number;
  usedToday: number;
  usedThisWeek: number;
  shiftsThisWeek: number;
  openShifts: number;
  pendingHolidays: number;
  draftRotas: number;
  phones: number;
  recent: AdminActivityEntry[];
  // Businesses that might want a phone call, and why
  attention: { id: string; name: string; issues: string[] }[];
  weeks: AdminWeek[];
}

// One week, from its Monday
export interface AdminWeek {
  start: string;
  people: number;
  newPeople: number;
  shifts: number;
  hours: number;
  unfilled: number;
  published: number;
  holidays: number;
  clockIns: number;
}

export interface AdminBusinessStats {
  id: string;
  name: string;
  pausedAt: string | null;
  stores: number;
  people: number;
  usedThisWeek: number;
  lastUsed: string | null;
  shiftsThisWeek: number;
  hoursThisWeek: number;
  openShifts: number;
  holidaysWaiting: number;
  scheduledUntil: string | null;
  issues: string[];
}

export interface AdminStats {
  weeks: AdminWeek[];
  businesses: AdminBusinessStats[];
  // How many businesses have each extra, and how many of those use it (null when that isn't recorded)
  extras: { id: string; on: number; using: number | null }[];
  reach: { people: number; last28Days: number; app: number; alerts: number; calendar: number; photo: number };
}

interface InBusiness {
  id: string;
  name: string;
}

export interface AdminWaiting {
  holidays: {
    id: string;
    userId: string;
    status: "PENDING";
    date: string;
    reason: string | null;
    createdAt: string;
    user: { id: string; firstName: string; lastName: string; location: { name: string } | null; business: InBusiness | null };
  }[];
  shifts: { id: string; date: string; startTime: string; endTime: string; location: string | null; rota: { location: { name: string } | null; business: InBusiness } }[];
  rotas: { id: string; name: string | null; startDate: string; endDate: string; updatedAt: string; location: { name: string } | null; business: InBusiness; _count: { shifts: number } }[];
}

export type BulkAction = "deactivate" | "reactivate" | "sign-out";

export interface AdminPersonRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isAssistantManager: boolean;
  active: boolean;
  phone: string | null;
  businessId: string | null;
  location: { id: string; name: string } | null;
  lastActiveAt: string | null;
}

export interface AdminBusiness {
  id: string;
  name: string;
  createdAt: string;
  // The extras its plan includes
  features: string[];
  // No one in it can sign in until it's resumed
  pausedAt: string | null;
  sharedStaff: boolean;
  // Only admins see these
  adminNotes: string | null;
  stores: { id: string; name: string; createdAt: string; _count: { users: number; rotas: number } }[];
  people: AdminPersonRow[];
  rotas: {
    id: string;
    name: string | null;
    startDate: string;
    endDate: string;
    status: "DRAFT" | "PUBLISHED";
    location: { name: string } | null;
    _count: { shifts: number };
  }[];
  counts: { pendingHolidays: number; openShifts: number; upcomingShifts: number; templates: number; categories: number };
}

export interface AdminPerson extends AdminPersonRow {
  createdAt: string;
  mutedAlerts: string[];
  hasCalendarFeed: boolean;
  business: { id: string; name: string } | null;
  category: { id: string; name: string; color: string } | null;
  workStores: { location: { id: string; name: string } }[];
  storeAccess: { canEdit: boolean; location: { id: string; name: string } }[];
  sessions: { id: string; signedInAt: string; lastUsedAt: string | null }[];
  phones: number;
  upcomingShifts: {
    id: string;
    date: string;
    startTime: string;
    endTime: string;
    location: string | null;
    status: string;
    rota: { status: string; location: { name: string } | null };
  }[];
  holidays: { id: string; date: string; status: string; reason: string | null }[];
  activity: AdminActivityEntry[];
}

export interface AdminSystem {
  dbMs: number;
  serverTime: string;
  uptimeSeconds: number;
  node: string;
  environment: string;
  commit: string | null;
  commitMessage: string | null;
  memoryMb: number;
  pushConfigured: boolean;
  swapApprovalRequired: boolean;
  counts: Record<
    | "businesses"
    | "stores"
    | "people"
    | "rotas"
    | "shifts"
    | "holidays"
    | "notifications"
    | "unread"
    | "activityEntries"
    | "sessions"
    | "expiredSessions"
    | "phones"
    | "templates"
    | "categories",
    number
  >;
}

export interface Audience {
  businessId?: string;
  locationId?: string;
  roles?: Role[];
  // These people, rather than a group
  userIds?: string[];
}

export async function getOverview() {
  const { data } = await client.get<AdminOverview>("/admin/overview");
  return data;
}

export async function getStats(weeks: number, businessId?: string) {
  const { data } = await client.get<AdminStats>("/admin/stats", { params: { weeks, businessId } });
  return data;
}

export async function getWaiting() {
  const { data } = await client.get<AdminWaiting>("/admin/waiting");
  return data;
}

export async function decideHoliday(input: { ids: string[]; status: "APPROVED" | "REJECTED"; reason?: string }) {
  const { data } = await client.post<{ count: number; workedShifts: number }>("/admin/holidays/decide", input);
  return data;
}

export async function requestCover(shiftId: string) {
  const { data } = await client.post<{ notified: number }>(`/admin/shifts/${shiftId}/request-cover`);
  return data;
}

export async function setPaused(id: string, paused: boolean) {
  const { data } = await client.put<{ id: string; name: string; pausedAt: string | null }>(`/admin/businesses/${id}/paused`, { paused });
  return data;
}

export async function setNotes(id: string, notes: string) {
  const { data } = await client.put<{ id: string; adminNotes: string | null }>(`/admin/businesses/${id}/notes`, { notes });
  return data;
}

// The last day each person used Rota, by their id
export async function getLastUsed() {
  const { data } = await client.get<Record<string, string>>("/admin/people/last-used");
  return data;
}

export async function bulkPeople(ids: string[], action: BulkAction) {
  const { data } = await client.post<{ count: number }>("/admin/people/bulk", { ids, action });
  return data;
}

// How many people have read each announcement, by its id
export async function getAnnouncementReads() {
  const { data } = await client.get<Record<string, number>>("/admin/announce/reads");
  return data;
}

export async function getActivity(params: { businessId?: string; userId?: string; action?: string; before?: string; limit?: number }) {
  const { data } = await client.get<{ items: AdminActivityEntry[]; more: boolean }>("/admin/activity", { params });
  return data;
}

export async function getActivityActions() {
  const { data } = await client.get<string[]>("/admin/activity/actions");
  return data;
}

export async function getBusiness(id: string) {
  const { data } = await client.get<AdminBusiness>(`/admin/businesses/${id}`);
  return data;
}

// Downloads everything the business has as a JSON file
export async function exportBusiness(id: string, name: string) {
  const { data } = await client.get(`/admin/businesses/${id}/export`, { responseType: "blob" });
  const url = URL.createObjectURL(data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function createStore(businessId: string, name: string) {
  const { data } = await client.post<{ id: string; name: string }>(`/admin/businesses/${businessId}/stores`, { name });
  return data;
}

export async function renameStore(id: string, name: string) {
  const { data } = await client.patch<{ id: string; name: string }>(`/admin/stores/${id}`, { name });
  return data;
}

export async function deleteStore(id: string) {
  await client.delete(`/admin/stores/${id}`);
}

export async function signOutBusiness(id: string) {
  const { data } = await client.post<{ sessions: number }>(`/admin/businesses/${id}/sign-out`);
  return data;
}

export async function getPerson(id: string) {
  const { data } = await client.get<AdminPerson>(`/admin/users/${id}`);
  return data;
}

export async function setRole(id: string, input: { role: Role; locationId?: string | null; isAssistantManager?: boolean }) {
  const { data } = await client.patch<AdminPersonRow>(`/admin/users/${id}/role`, input);
  return data;
}

export async function endSession(id: string) {
  await client.delete(`/admin/sessions/${id}`);
}

export async function signInAs(id: string) {
  const { data } = await client.post<{ accessToken: string; expiresAt: string; admin: string; user: User }>(`/admin/users/${id}/sign-in-as`);
  return data;
}

export async function audienceSize(audience: Audience) {
  const { data } = await client.post<{ count: number }>("/admin/announce/audience", audience);
  return data;
}

export async function announce(input: Audience & { title: string; body: string }) {
  const { data } = await client.post<{ count: number }>("/admin/announce", input);
  return data;
}

export async function getSystem() {
  const { data } = await client.get<AdminSystem>("/admin/system");
  return data;
}

export async function cleanUp(what: "sessions" | "notifications") {
  const { data } = await client.post<{ removed: number }>("/admin/system/clean-up", { what });
  return data;
}
