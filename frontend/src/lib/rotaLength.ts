import type { Rota } from "../types";
import { addDays, fromDateString, toDateString } from "./dateUtils";

// Rotas run for whole weeks. The server has the same limit.
export const MAX_ROTA_WEEKS = 8;
const DEFAULT_ROTA_WEEKS = 2;

type Dates = Pick<Rota, "startDate" | "endDate">;

export const weeksLabel = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;
export const WEEK_OPTIONS = Array.from({ length: MAX_ROTA_WEEKS }, (_, i) => ({ value: String(i + 1), label: weeksLabel(i + 1) }));

export const rotaWeeks = (r: Dates) =>
  Math.max(1, Math.ceil((Math.round((fromDateString(r.endDate.slice(0, 10)).getTime() - fromDateString(r.startDate.slice(0, 10)).getTime()) / 86_400_000) + 1) / 7));

// The last day of a rota this many weeks long, from "YYYY-MM-DD"
export const rotaEnd = (start: string, weeks: number) => toDateString(addDays(fromDateString(start), weeks * 7 - 1));

// How long to make a store's next rota: the same as its latest one
export function usualWeeks(storeRotas: Dates[]) {
  const latest = [...storeRotas].sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  return latest ? Math.min(rotaWeeks(latest), MAX_ROTA_WEEKS) : DEFAULT_ROTA_WEEKS;
}
