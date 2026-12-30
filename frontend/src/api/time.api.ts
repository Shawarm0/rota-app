import client from "./client";

// Availability, pay and clocking

export type AvailabilityKind = "UNAVAILABLE" | "ONLY";

export interface AvailabilityRule {
  id: string;
  userId: string;
  // Weekly pattern: Monday = 0. One-off: date instead
  dayOfWeek: number | null;
  date: string | null;
  kind: AvailabilityKind;
  startTime: string | null;
  endTime: string | null;
  note: string | null;
}

export interface WeeklyDay {
  dayOfWeek: number;
  kind: AvailabilityKind;
  startTime?: string | null;
  endTime?: string | null;
}

export async function getMyAvailability() {
  const { data } = await client.get<AvailabilityRule[]>("/availability/mine");
  return data;
}

export async function saveWeekly(days: WeeklyDay[]) {
  const { data } = await client.put<AvailabilityRule[]>("/availability/mine/weekly", { days });
  return data;
}

export async function addUnavailableDate(input: { date: string; startTime?: string | null; endTime?: string | null; note?: string | null }) {
  const { data } = await client.post<AvailabilityRule>("/availability/mine/dates", input);
  return data;
}

export async function removeUnavailableDate(id: string) {
  await client.delete(`/availability/mine/dates/${id}`);
}

export async function getTeamAvailability(from: string, to: string) {
  const { data } = await client.get<AvailabilityRule[]>("/availability", { params: { from, to } });
  return data;
}

// ---------- Pay

export type SalaryPeriod = "WEEK" | "MONTH" | "YEAR";

// Either an hourly rate, or a salary paid the same whatever the hours
export interface PayRateRow {
  id: string;
  pencePerHour: number | null;
  salaryPence: number | null;
  salaryPeriod: SalaryPeriod | null;
  effectiveFrom: string;
}
export type NewPay = { pencePerHour: number } | { salaryPence: number; salaryPeriod: SalaryPeriod };

export async function getRates() {
  const { data } = await client.get<{ userId: string; rates: PayRateRow[] }[]>("/pay/rates");
  return data;
}

export async function setRate(userId: string, pay: NewPay, effectiveFrom: string) {
  const { data } = await client.put<PayRateRow>(`/pay/rates/${userId}`, { ...pay, effectiveFrom });
  return data;
}

export async function deleteRate(id: string) {
  await client.delete(`/pay/rates/entry/${id}`);
}

export async function setClockArea(locationId: string, area: { latitude: number; longitude: number; radiusMeters: number } | null) {
  const { data } = await client.put<{ id: string; name: string; latitude: number | null; longitude: number | null; clockRadiusMeters: number | null }>(
    `/pay/clock-area/${locationId}`,
    { area },
  );
  return data;
}

export async function setBudget(locationId: string, weeklyBudgetPence: number | null) {
  const { data } = await client.put<{ id: string; name: string; weeklyBudgetPence: number | null }>(`/pay/budget/${locationId}`, { weeklyBudgetPence });
  return data;
}

export interface CostEstimate {
  days: Record<string, { pence: number; minutes: number }>;
  totalPence: number;
  totalMinutes: number;
  missingRates: number;
  budgetPence: number | null;
}

export async function estimate(shifts: { userId: string | null; date: string; startTime: string; endTime: string }[], storeId?: string | null) {
  const { data } = await client.post<CostEstimate>("/pay/estimate", { shifts, storeId });
  return data;
}

// ---------- Clocking

export type TimeEntryStatus = "OPEN" | "PENDING" | "APPROVED";

export interface EntryShift {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
  rota: { locationId: string | null; location: { id: string; name: string } | null };
  // Today's shifts only: set when the store only lets people clock in nearby
  fence?: { store: string; radiusMeters: number } | null;
}

export interface Position {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface TimeEntry {
  id: string;
  userId: string;
  shiftId: string | null;
  locationId: string | null;
  clockIn: string;
  // How far from the store they clocked in, in metres (stores with a location only)
  clockInDistanceM: number | null;
  clockOut: string | null;
  // They clocked out and undid it, so the time ran on
  clockOutUndone: boolean;
  breakMinutes: number;
  breakStartedAt: string | null;
  status: TimeEntryStatus;
  editedById: string | null;
  note: string | null;
  approvedAt: string | null;
  location: { id: string; name: string; clockRadiusMeters?: number | null } | null;
  shift: EntryShift | null;
}

export interface MyClock {
  open: TimeEntry | null;
  shifts: EntryShift[];
  done: TimeEntry[];
}

export async function getMyClock() {
  const { data } = await client.get<MyClock>("/time/me");
  return data;
}

export async function clockIn(shiftId?: string | null, position?: Position | null) {
  const { data } = await client.post<TimeEntry>("/time/clock-in", { shiftId: shiftId ?? null, position: position ?? null });
  return data;
}

export async function startBreak() {
  const { data } = await client.post<TimeEntry>("/time/break/start");
  return data;
}

export async function endBreak() {
  const { data } = await client.post<TimeEntry>("/time/break/end");
  return data;
}

// Clocked out by mistake: carry on, within half an hour (and from the store, if it has a location)
export const UNDO_CLOCK_OUT_MINUTES = 30;
export async function undoClockOut(position?: Position | null) {
  const { data } = await client.post<TimeEntry>("/time/undo-clock-out", { position: position ?? null });
  return data;
}

export async function clockOut() {
  const { data } = await client.post<TimeEntry>("/time/clock-out");
  return data;
}

// Clock out part-way through a shift; the managers are told why
export async function leaveEarly(reason: string) {
  const { data } = await client.post<TimeEntry>("/time/leave-early", { reason });
  return data;
}
export const LEFT_EARLY = "Left early: ";

type Person = { id: string; firstName: string; lastName: string; email: string };

export interface SheetEntry extends TimeEntry {
  user: Person;
  workedMinutes: number;
  // Owners only
  pencePerHour: number | null;
  // Paid by salary that day, so the hours cost nothing extra
  salaried: boolean;
}

export interface SheetShift extends EntryShift {
  userId: string;
  user: Person;
  minutes: number;
  pencePerHour: number | null;
  salaried: boolean;
}

export interface Timesheet {
  // Whether staff clock in; if not, the rota's shifts are the hours and entries is empty
  clocks: boolean;
  stores: { id: string; name: string }[];
  showPay: boolean;
  entries: SheetEntry[];
  shifts: SheetShift[];
  // Owners only: salary for the period per salaried person, e.g. salary "£2,000 a month"
  salaries: { user: Person; pence: number; salary: string; store: string | null }[];
}

export async function getTimesheet(from: string, to: string, stores?: string[]) {
  const { data } = await client.get<Timesheet>("/time/timesheet", { params: { from, to, stores: stores?.join(",") || undefined } });
  return data;
}

export async function approveEntries(ids: string[]) {
  const { data } = await client.post<{ approved: number; skipped: number }>("/time/approve", { ids });
  return data;
}

export interface EntryInput {
  clockIn: string;
  clockOut: string | null;
  breakMinutes: number;
  note?: string | null;
}

export async function updateEntry(id: string, input: EntryInput) {
  const { data } = await client.patch<TimeEntry>(`/time/entries/${id}`, input);
  return data;
}

export async function createEntry(input: EntryInput & { userId: string; locationId: string; shiftId?: string | null }) {
  const { data } = await client.post<TimeEntry>("/time/entries", input);
  return data;
}

export async function deleteEntry(id: string) {
  await client.delete(`/time/entries/${id}`);
}

// Downloads approved hours as a CSV; says how many entries were left out because they're not approved yet
// person: one person's hours only
export async function exportPayroll(from: string, to: string, stores: string[] | undefined, format: "summary" | "detail", file: "csv" | "pdf" = "csv", person?: string) {
  const res = await client.get("/time/export", {
    params: { from, to, stores: stores?.join(",") || undefined, format, file: file === "pdf" ? "pdf" : undefined, person: person || undefined },
    responseType: "blob",
  });
  const name = /filename="([^"]+)"/.exec(String(res.headers["content-disposition"] ?? ""))?.[1] ?? `payroll-${from}-to-${to}.${file}`;
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  return { waiting: Number(res.headers["x-waiting-approval"] ?? 0) };
}
