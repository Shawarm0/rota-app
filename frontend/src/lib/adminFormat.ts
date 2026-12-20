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
