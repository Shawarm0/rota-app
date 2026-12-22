import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import * as shiftApi from "../api/shift.api";
import { useApprovedHolidays } from "./useHolidays";
import { usePermissions } from "./usePermissions";
import { toHours } from "../lib/time";
import { useTeamAvailability } from "./useTime";
import { availabilityClash } from "../lib/availabilityRules";

export interface DayShift {
  // The shift's id (or the rota builder's local id), so the shift being edited doesn't clash with itself
  key: string;
  userId: string | null;
  startTime: string;
  endTime: string;
  rotaId?: string;
}

export type AvailabilityTone = "ok" | "warn" | "bad";
export interface Availability {
  tone: AvailabilityTone;
  label: string;
  // Can't be saved: they're off, or already working. (Not being available is only a warning.)
  blocked?: boolean;
}

// Minutes from midnight, with an end at or before the start running past midnight
function span(startTime: string, endTime: string): [number, number] {
  const a = Math.round(toHours(startTime) * 60);
  let b = Math.round(toHours(endTime) * 60);
  if (b <= a) b += 24 * 60;
  return [a, b];
}

export function overlaps(a: { startTime: string; endTime: string }, b: { startTime: string; endTime: string }) {
  const [a1, a2] = span(a.startTime, a.endTime);
  const [b1, b2] = span(b.startTime, b.endTime);
  return a1 < b2 && b1 < a2;
}

interface Options {
  // Shifts not saved yet (the rota builder's draft), used instead of the saved copy of that rota
  localShifts?: DayShift[];
  localRotaId?: string | null;
  enabled?: boolean;
}

// Who's free on a day: holidays, and shifts that clash with the times being set.
// Used by the people picker, Shifts to cover suggestions and the rota builder's warnings.
export function useDayAvailability(date: string | null | undefined, { localShifts, localRotaId, enabled = true }: Options = {}) {
  const { canManageStaff } = usePermissions();
  const on = enabled && !!date && canManageStaff;
  const { data: saved } = useQuery({
    queryKey: ["allShifts", date, date, ""],
    queryFn: () => shiftApi.getAllShifts(date!, date!),
    enabled: on,
  });
  const { data: holidays } = useApprovedHolidays(date ?? undefined, date ?? undefined, on);
  // When people said they can't work (their weekly pattern and one-off dates)
  const { data: rules } = useTeamAvailability(date ?? undefined, date ?? undefined, on);

  const shifts: DayShift[] = useMemo(() => {
    const fromServer = (saved ?? [])
      .filter((s) => !localRotaId || s.rotaId !== localRotaId)
      .map((s) => ({ key: s.id, userId: s.userId, startTime: s.startTime, endTime: s.endTime, rotaId: s.rotaId }));
    return [...fromServer, ...(localShifts ?? [])];
  }, [saved, localShifts, localRotaId]);

  return useMemo(() => {
    const dayHolidays = on ? (holidays ?? []).filter((h) => h.date.slice(0, 10) === date) : [];
    const fn = (userId: string, times?: { startTime?: string; endTime?: string }, excludeKey?: string): Availability => {
      const hol = dayHolidays.find((h) => h.userId === userId);
      if (hol?.status === "APPROVED") return { tone: "bad", label: "On holiday", blocked: true };
      const theirs = shifts.filter((s) => s.userId === userId && s.key !== excludeKey);
      const valid = times?.startTime && times?.endTime;
      const clash = valid ? theirs.find((s) => overlaps(s, times as { startTime: string; endTime: string })) : undefined;
      if (clash) return { tone: "bad", label: `Clashes ${clash.startTime}–${clash.endTime}`, blocked: true };
      const unavailable = date ? availabilityClash(rules, userId, date, times) : null;
      if (unavailable) return { tone: "bad", label: unavailable };
      if (hol) return { tone: "warn", label: "Holiday requested" };
      if (theirs.length) {
        const first = [...theirs].sort((a, b) => toHours(a.startTime) - toHours(b.startTime))[0];
        return { tone: "warn", label: `Working ${first.startTime}–${first.endTime}${theirs.length > 1 ? ` +${theirs.length - 1}` : ""}` };
      }
      return { tone: "ok", label: "Free" };
    };
    // Whether the day's shifts and holidays have loaded, so no one shows as free too early
    return Object.assign(fn, { ready: on && !!saved && !!holidays });
  }, [shifts, holidays, date, on, saved, rules]);
}
