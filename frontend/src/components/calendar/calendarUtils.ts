import { isDark } from "../../lib/theme";
import type { CSSProperties } from "react";
import type { HolidayRequest, Shift } from "../../types";
import { addDays, getMonday, isSameDay, toDateString } from "../../lib/dateUtils";
import { shiftHours, toHours } from "../../lib/time";

export type CalendarView = "month" | "week" | "day";

// The usual iris, for businesses without roles
export const NO_ROLE_COLOR = "#5B5BD6";
// Where there are roles, shifts without one are grey, so they can't be taken for a purple role
export const BESIDE_ROLES_COLOR = "#7A8291";

// Everyone but you, on a staff member's calendar
export const TEAMMATE_COLOR = "#9AA0AA";

export const shiftStore = (s: Shift) => s.location ?? s.rota?.location?.name ?? "";
export const personName = (s: Shift) => (s.user ? `${s.user.firstName} ${s.user.lastName}` : "Open shift");
export const isPending = (s: Shift) => s.crossStoreStatus === "PENDING";
export const isOpen = (s: Shift) => s.status === "AVAILABLE" || !s.userId;

export function initials(s: Shift) {
  if (!s.user) return "?";
  return `${s.user.firstName[0] ?? ""}${s.user.lastName[0] ?? ""}`.toUpperCase();
}

export const byStart = (a: Shift, b: Shift) =>
  toHours(a.startTime) - toHours(b.startTime) || toHours(a.endTime) - toHours(b.endTime) || personName(a).localeCompare(personName(b));

// One entry per person, so a split day stays on one row. Open shifts stay separate.
export function groupByPerson(shifts: Shift[]): Shift[][] {
  const groups = new Map<string, Shift[]>();
  for (const s of shifts) {
    const key = s.userId && s.status !== "AVAILABLE" ? s.userId : `shift:${s.id}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()].map((g) => [...g].sort(byStart)).sort((a, b) => byStart(a[0], b[0]));
}

// Shifts under a heading per store, alphabetically, with shifts that have no store last
export function groupByStore(shifts: Shift[]): { store: string; shifts: Shift[] }[] {
  const stores = [...new Set(shifts.map(shiftStore))].sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b)));
  return stores.map((store) => ({ store, shifts: shifts.filter((s) => shiftStore(s) === store) }));
}

// Hours worked (open shifts aren't anyone's hours yet)
export const workedHours = (shifts: Shift[]) =>
  shifts.filter((s) => !isOpen(s)).reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
export const peopleCount = (shifts: Shift[]) => new Set(shifts.filter((s) => !isOpen(s)).map((s) => s.userId)).size;

export const shiftsOn = (shifts: Shift[] | undefined, day: Date) => (shifts ?? []).filter((s) => isSameDay(s.date, day)).sort(byStart);

// The people someone's working with on a day: anyone at the store they're at, first in first. No one on a day off.
export function workingWith(team: Shift[] | undefined, me: string | undefined, day: Date): Shift[] {
  const on = shiftsOn(team, day);
  const myStores = new Set(on.filter((s) => s.userId === me).map(shiftStore));
  return on.filter((s) => s.userId !== me && !isOpen(s) && myStores.has(shiftStore(s)));
}

export const holidaysOn = (holidays: HolidayRequest[] | undefined, day: Date) => (holidays ?? []).filter((h) => isSameDay(h.date, day));

function rgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  return Number.isNaN(n) ? [91, 91, 214] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function tint(hex: string, alpha: number) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// The colour as a solid tint over the card (white, or the dark card in dark mode), so nothing behind a block shows through it
export function tintSolid(hex: string, amount: number) {
  const [r, g, b] = rgb(hex);
  const dark = isDark();
  const base = dark ? [22, 24, 29] : [255, 255, 255];
  const a = dark ? Math.min(1, amount * 1.9) : amount;
  const mix = (c: number, i: number) => Math.round(base[i] + (c - base[i]) * a);
  return `rgb(${mix(r, 0)}, ${mix(g, 1)}, ${mix(b, 2)})`;
}

function luminance(hex: string) {
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgb(hex);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

// White or ink, whichever reads better on a role's colour
export function readableOn(hex: string) {
  const l = luminance(hex);
  return (1.05 / (l + 0.05) >= (l + 0.05) / 0.0625) ? "#ffffff" : "#0f1115";
}

// How a shift block looks everywhere in the calendar. Colour is always the role.
// Filled: assigned. Outlined: additional. Hatched: open. Dashed amber: waiting for another store's approval.
export function blockLook(s: Shift, color: string): { className: string; style?: CSSProperties } {
  if (isOpen(s)) return { className: "hatch-open border border-line text-fg-2" };
  if (isPending(s)) return { className: "border border-dashed border-warn-line bg-warn-soft text-warn-ink" };
  if (s.status === "ADDITIONAL") return { className: "border-[1.5px] bg-white text-fg", style: { borderColor: color } };
  return { className: "border text-fg", style: { backgroundColor: tintSolid(color, 0.16), borderColor: tint(color, 0.32) } };
}

export function statusNote(s: Shift) {
  if (isOpen(s)) return "Open shift";
  if (isPending(s)) return "Awaiting approval";
  if (s.status === "ADDITIONAL") return "Additional";
  return null;
}

// The dates a view shows, and what to fetch for it
export function visibleRange(view: CalendarView, cursor: Date): { start: Date; end: Date } {
  if (view === "month") {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    return { start: getMonday(first), end: addDays(getMonday(last), 6) };
  }
  // The day view fetches its whole week so the day strip can show counts
  const monday = getMonday(cursor);
  return { start: monday, end: addDays(monday, 6) };
}

export function daysBetween(start: Date, end: Date) {
  const out: Date[] = [];
  for (let d = new Date(start); toDateString(d) <= toDateString(end); d = addDays(d, 1)) out.push(new Date(d));
  return out;
}
