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

export type BillingStatus = "NONE" | "FREE" | "TRIAL" | "TRIAL_ENDED" | "UNPAID" | "PAID" | "OVERDUE";

// Where a business stands with its plan. Dates are whole days; "until" ones are the last day covered.
export interface Billing {
  status: BillingStatus;
  pricePence: number;
  yearly: boolean;
  monthlyPence: number;
  trialEndsOn: string | null;
  paidUntil: string | null;
  // The day the next payment would cover up to
  nextPaidUntil: string | null;
}

export interface BusinessBill extends Billing {
  id: string;
  name: string;
  pausedAt: string | null;
  plan: string | null;
}

export interface MoneyTotals {
  monthlyPence: number;
  paying: number;
  receivedPence: number;
  payments: number;
  trialPence: number;
  trials: number;
  noPlan: number;
}

export interface PlanInput {
  name: string;
  pricePence: number;
  yearly: boolean;
  features: string[];
  // Null for as many as they like
  maxPeople: number | null;
}
export interface Plan extends PlanInput {
  id: string;
  businesses: number;
}

export interface Payment {
  id: string;
  amountPence: number;
  paidOn: string;
  paidUntil: string;
  note: string | null;
}

export type SetupStep = "ownerIn" | "store" | "staff" | "staffIn" | "rota" | "published";
export type Setup = Record<SetupStep, boolean>;

export interface AdminOverview {
  businesses: number;
  stores: number;
  people: number;
  owners: number;
  managers: number;
  employees: number;
  usedToday: number;
  usedThisWeek: number;
  openShifts: number;
  pendingHolidays: number;
  draftRotas: number;
  recent: AdminActivityEntry[];
  // Businesses that might want a phone call, and why
  attention: { id: string; name: string; issues: string[] }[];
  // Ones that haven't got everything going yet
  setup: { id: string; name: string; createdAt: string; steps: Setup; done: number }[];
  // People who keep trying to sign in and can't
  trouble: { id: string; firstName: string; lastName: string; business: string | null; tries: number; lastTry: string }[];
  money: MoneyTotals;
  // Late payers, and trials that are over or nearly
  chase: BusinessBill[];
}

export type SignInResult = "OK" | "WRONG_PASSWORD" | "WRONG_CODE" | "DEACTIVATED" | "CLOSED" | "MAINTENANCE" | "TOO_MANY" | "NO_ACCOUNT";
export interface SignIns {
  tries: { id: string; result: SignInResult; device: string | null; createdAt: string }[];
  lastIn: string | null;
  problems: { code: "DEACTIVATED" | "PAUSED" | "TRIAL" | "MAINTENANCE" | "WRONG_EMAIL" | "WRONG_PASSWORD" | "WRONG_CODE" | "TOO_MANY"; count?: number; email?: string }[];
}

export interface AdminSearch {
  people: (AdminPersonRow & { business: { name: string } | null })[];
  businesses: { id: string; name: string; pausedAt: string | null; _count: { users: number } }[];
  stores: { id: string; name: string; business: { id: string; name: string } }[];
  bin: { id: string; firstName: string; lastName: string; business: { name: string } | null }[];
}

export interface Bin {
  businesses: { id: string; name: string; deletedAt: string; by: string | null; people: number; daysLeft: number }[];
  people: { id: string; firstName: string; lastName: string; email: string; role: string; isAssistantManager: boolean; business: string | null; deletedAt: string; by: string; daysLeft: number }[];
}

export interface BannerInput {
  message: string;
  tone: "info" | "warn";
  businessId: string | null;
  // Null for straight away
  startsAt: string | null;
  // Null until it's taken down
  endsAt: string | null;
}
export interface AdminBanner extends BannerInput {
  id: string;
  startsAt: string;
  business: { id: string; name: string } | null;
}
export interface ClosureInput {
  message: string | null;
  startsAt: string | null;
  endsAt: string | null;
}
export interface AdminStatus {
  banners: AdminBanner[];
  closure: (ClosureInput & { startsAt: string }) | null;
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
  billing: Billing & { plan: { id: string; name: string; pricePence: number; yearly: boolean; maxPeople: number | null; features: string[] } | null; customPricePence: number | null; closeAfterTrial: boolean; payments: Payment[] };
  setup: Setup | null;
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
  twoStep: boolean;
  signIns: SignIns;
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

export async function searchAll(q: string) {
  const { data } = await client.get<AdminSearch>("/admin/search", { params: { q } });
  return data;
}

// Plans and payments
export async function getPlans() {
  const { data } = await client.get<{ plans: Plan[]; money: MoneyTotals & { businesses: BusinessBill[] } }>("/admin/plans");
  return data;
}
export const savePlan = async ({ id, ...input }: PlanInput & { id?: string }) => (id ? await client.put(`/admin/plans/${id}`, input) : await client.post("/admin/plans", input)).data as Plan;
export const deletePlan = async (id: string) => void (await client.delete(`/admin/plans/${id}`));
export interface BusinessPlanInput {
  planId: string | null;
  customPricePence: number | null;
  trialEndsOn: string | null;
  closeAfterTrial: boolean;
}
export const setBusinessPlan = async ({ businessId, ...input }: BusinessPlanInput & { businessId: string }) => void (await client.put(`/admin/businesses/${businessId}/plan`, input));
export const addPayment = async ({ businessId, ...input }: { businessId: string; amountPence: number; paidOn: string; paidUntil: string; note?: string }) =>
  void (await client.post(`/admin/businesses/${businessId}/payments`, input));
export const deletePayment = async (id: string) => void (await client.delete(`/admin/payments/${id}`));

// The bin
export async function getBin() {
  const { data } = await client.get<Bin>("/admin/bin");
  return data;
}
export type BinKind = "people" | "businesses";
export const restore = async ({ kind, id }: { kind: BinKind; id: string }) => (await client.post<{ name: string; shifts?: number; people?: number }>(`/admin/bin/${kind}/${id}/restore`)).data;
export const deleteForGood = async ({ kind, id, name }: { kind: BinKind; id: string; name?: string }) => void (await client.delete(`/admin/bin/${kind}/${id}`, { data: { name } }));

// Banners, and closing Rota
export async function getStatus() {
  const { data } = await client.get<AdminStatus>("/admin/status");
  return data;
}
export const saveBanner = async ({ id, ...input }: BannerInput & { id?: string }) => void (id ? await client.put(`/admin/banners/${id}`, input) : await client.post("/admin/banners", input));
export const deleteBanner = async (id: string) => void (await client.delete(`/admin/banners/${id}`));
export const setClosure = async (closure: ClosureInput | null) => void (await client.put("/admin/closure", { closure }));

export const turnOffTwoStepFor = async (id: string) => void (await client.post(`/admin/users/${id}/two-step/off`));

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
