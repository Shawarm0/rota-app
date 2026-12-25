import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as timeApi from "../api/time.api";
import { toast } from "../components/ui/Toast";
import { askApp, inIosApp } from "../lib/appBridge";
import { useFeatures } from "./useFeatures";
import { usePermissions } from "./usePermissions";

const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback;

// ---------- Availability

export function useMyAvailability() {
  return useQuery({ queryKey: ["availability", "mine"], queryFn: timeApi.getMyAvailability });
}

export function useSaveWeekly() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: timeApi.saveWeekly,
    onSuccess: (rules) => {
      qc.setQueryData(["availability", "mine"], rules);
      qc.invalidateQueries({ queryKey: ["availability", "team"] });
      toast("Availability saved", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't save your availability"), "error"),
  });
}

export function useAddUnavailableDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: timeApi.addUnavailableDate,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["availability"] });
      toast("Added. Your managers will see it when they build the rota.", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't add the date"), "error"),
  });
}

export function useRemoveUnavailableDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: timeApi.removeUnavailableDate,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["availability"] }),
    onError: (err) => toast(errorText(err, "Couldn't remove the date"), "error"),
  });
}

// Everyone's availability for building rotas (managers only)
export function useTeamAvailability(from: string | undefined, to: string | undefined, enabled = true) {
  const { canManageStaff } = usePermissions();
  const { has } = useFeatures();
  return useQuery({
    queryKey: ["availability", "team", from, to],
    queryFn: () => timeApi.getTeamAvailability(from!, to!),
    enabled: enabled && canManageStaff && !!from && !!to && has("AVAILABILITY"),
    staleTime: 60_000,
  });
}

// ---------- Pay

export function usePayRates(enabled = true) {
  const { has } = useFeatures();
  return useQuery({ queryKey: ["payRates"], queryFn: timeApi.getRates, enabled: enabled && has("TIMESHEETS", "WAGES") });
}

export function useSetRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, pay, effectiveFrom }: { userId: string; pay: timeApi.NewPay; effectiveFrom: string }) => timeApi.setRate(userId, pay, effectiveFrom),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["payRates"] });
      qc.invalidateQueries({ queryKey: ["labourCost"] });
      qc.invalidateQueries({ queryKey: ["timesheet"] });
      toast("Pay saved", "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't save the pay rate"), "error"),
  });
}

export function useDeleteRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: timeApi.deleteRate,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["payRates"] });
      qc.invalidateQueries({ queryKey: ["labourCost"] });
    },
    onError: (err) => toast(errorText(err, "Couldn't remove the pay rate"), "error"),
  });
}

export function useSetClockArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, area }: { locationId: string; area: { latitude: number; longitude: number; radiusMeters: number } | null }) =>
      timeApi.setClockArea(locationId, area),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["locations"] });
      toast(s.latitude === null ? `Anyone can clock in for ${s.name} from anywhere` : `Staff now clock in within ${s.clockRadiusMeters} m of ${s.name}`, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't save the location"), "error"),
  });
}

export function useSetBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, pence }: { locationId: string; pence: number | null }) => timeApi.setBudget(locationId, pence),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["locations"] });
      qc.invalidateQueries({ queryKey: ["labourCost"] });
      toast(s.weeklyBudgetPence === null ? `Budget removed for ${s.name}` : `Budget saved for ${s.name}`, "success");
    },
    onError: (err) => toast(errorText(err, "Couldn't save the budget"), "error"),
  });
}

// What the shifts being built cost. Asked for a moment after the last change, so typing doesn't flood the server.
export function useLabourCost(shifts: { userId: string | null; date: string; startTime: string; endTime: string }[], storeId: string | null | undefined, enabled = true) {
  const { canManageStaff, isAssistantManager } = usePermissions();
  const { has } = useFeatures();
  const key = JSON.stringify(shifts.filter((s) => s.userId).map((s) => [s.userId, s.date, s.startTime, s.endTime]));
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(key), 600);
    return () => window.clearTimeout(t);
  }, [key]);
  return useQuery({
    queryKey: ["labourCost", storeId ?? null, settled],
    queryFn: () => {
      const list = (JSON.parse(settled) as [string, string, string, string][]).map(([userId, date, startTime, endTime]) => ({ userId, date, startTime, endTime }));
      return timeApi.estimate(list, storeId);
    },
    // Store managers and owners; assistant managers don't see costs
    enabled: enabled && canManageStaff && !isAssistantManager && has("WAGES"),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  });
}

// ---------- Clocking

export function useMyClock(enabled = true) {
  const { has } = useFeatures();
  return useQuery({ queryKey: ["myClock"], queryFn: timeApi.getMyClock, enabled: enabled && has("TIMESHEETS"), refetchInterval: 60_000 });
}

// Today's shifts they're clocked in for ("open") or have clocked out of ("done"): too late to ask for the day off
export function useClockedShifts(enabled = true) {
  const { data } = useMyClock(enabled);
  const map = new Map<string, "open" | "done">();
  for (const e of data?.done ?? []) if (e.shiftId) map.set(e.shiftId, "done");
  if (data?.open?.shiftId) map.set(data.open.shiftId, "open");
  return map;
}

function useClockAction<T>(fn: (arg: T) => Promise<timeApi.TimeEntry>, success: string | null, fallback: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["myClock"] });
      qc.invalidateQueries({ queryKey: ["timesheet"] });
      if (success) toast(success, "success");
      // The iPhone app's Lock Screen timer and widget follow
      if (inIosApp()) askApp("refresh").catch(() => {});
    },
    onError: (err) => {
      qc.invalidateQueries({ queryKey: ["myClock"] });
      toast(errorText(err, fallback), "error");
    },
  });
}

export const useClockIn = () =>
  useClockAction(
    ({ shiftId, position }: { shiftId?: string | null; position?: timeApi.Position | null }) => timeApi.clockIn(shiftId, position),
    "Clocked in",
    "Couldn't clock you in",
  );
export const useStartBreak = () => useClockAction(() => timeApi.startBreak(), "Break started", "Couldn't start your break");
export const useEndBreak = () => useClockAction(() => timeApi.endBreak(), "Welcome back", "Couldn't end your break");
// The card says "Clocked out" itself, with an Undo
export const useClockOut = () => useClockAction(() => timeApi.clockOut(), null, "Couldn't clock you out");
export const useLeaveEarly = () => useClockAction((reason: string) => timeApi.leaveEarly(reason), null, "Couldn't clock you out");
export const useUndoClockOut = () =>
  useClockAction((position: timeApi.Position | null | undefined) => timeApi.undoClockOut(position), "You're clocked in again", "Couldn't undo the clock-out");

export function useTimesheet(from: string, to: string, stores: string[] | undefined, enabled = true) {
  return useQuery({
    queryKey: ["timesheet", from, to, stores?.join(",") ?? ""],
    queryFn: () => timeApi.getTimesheet(from, to, stores),
    enabled,
    refetchInterval: 60_000,
  });
}

function useSheetAction<T, R>(fn: (arg: T) => Promise<R>, fallback: string, success?: (r: R) => string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["timesheet"] });
      if (success) toast(success(r), "success");
    },
    onError: (err) => toast(errorText(err, fallback), "error"),
  });
}

export const useApproveEntries = () =>
  useSheetAction(timeApi.approveEntries, "Couldn't approve those hours", (r) => (r.approved === 1 ? "Hours approved" : `${r.approved} approved`));
export const useUpdateEntry = () =>
  useSheetAction(({ id, ...input }: timeApi.EntryInput & { id: string }) => timeApi.updateEntry(id, input), "Couldn't save the hours", () => "Hours saved");
export const useCreateEntry = () => useSheetAction(timeApi.createEntry, "Couldn't add the hours", () => "Hours added");
export const useDeleteEntry = () => useSheetAction(timeApi.deleteEntry, "Couldn't delete the hours", () => "Hours deleted");
