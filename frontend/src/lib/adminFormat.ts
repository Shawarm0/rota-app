import { formatActivityDate, formatActivityTime } from "./activity";
import { term } from "./terms";

// Small text helpers for the admin screens

export const footerClass = "ml-auto flex gap-2";

export function normaliseName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

// "today 14:05", "yesterday 09:12", "3 Dec"
export function whenText(iso: string) {
  const day = formatActivityDate(iso);
  return day === "Today" || day === "Yesterday" ? `${day.toLowerCase()} ${formatActivityTime(iso)}` : day;
}

// The same for a day alone, "2026-12-03": "today", "yesterday", "3 Dec"
export function dayWords(date: string) {
  const day = formatActivityDate(`${date}T12:00:00`);
  return day === "Today" || day === "Yesterday" ? day.toLowerCase() : day;
}

// Active, but no sign of them using Rota in the last two weeks (or at all). Not known until the days have loaded.
export function isQuiet(p: { id: string; active?: boolean }, lastUsed: Record<string, string> | undefined) {
  if (!p.active || !lastUsed) return false;
  const last = lastUsed[p.id];
  return !last || Date.now() - new Date(`${last}T12:00:00`).getTime() > 14 * 86_400_000;
}

// "Owner", "Store manager", "Assistant manager", "Employee"
export function roleText(p: { role: string; isAssistantManager?: boolean }) {
  if (p.role === "OWNER") return "Owner";
  if (p.role === "MANAGER") return `${term.Store} manager`;
  if (p.role === "SYSTEM_ADMIN") return "Admin";
  return p.isAssistantManager ? "Assistant manager" : "Employee";
}

export function roleBadge(p: { role: string }) {
  return p.role === "OWNER" ? "purple" : p.role === "MANAGER" ? "blue" : "gray";
}
