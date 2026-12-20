import {
  Home,
  Calendar,
  CalendarPlus,
  Clock,
  ShoppingBag,
  Sun,
  Bell,
  Settings,
  Users,
  BarChart3,
  AlertCircle,
  LayoutTemplate,
  Shield,
  Inbox,
  Building2,
  History,
  Megaphone,
  Server,
  CalendarCheck,
  Timer,
  Store,
  type LucideIcon,
} from "lucide-react";
import { term } from "./terms";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  // Which count to show beside it, if any
  badge?: "cover" | "holidays" | "requests" | "notifications";
  // Match the path exactly (for routes that are a prefix of others)
  end?: boolean;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

export interface NavAccess {
  // Owners manage stores; store managers only categories
  isOwner?: boolean;
  isManager: boolean;
  isAssistantManager: boolean;
  isSystemAdmin: boolean;
}

const item = {
  managerHome: { to: "/manager", label: "Home", icon: Home, end: true },
  home: { to: "/dashboard", label: "Home", icon: Home },
  myShifts: { to: "/my-shifts", label: "My shifts", icon: Clock },
  calendar: { to: "/calendar", label: "Calendar", icon: Calendar },
  shiftPot: { to: "/shift-pot", label: "Shift pot", icon: ShoppingBag },
  holidays: { to: "/holidays", label: "Holidays", icon: Sun, badge: "holidays" },
  rotaBuilder: { to: "/manager/rota-builder", label: "Rota builder", icon: CalendarPlus },
  cover: { to: "/manager/shifts-to-cover", label: "Shifts to cover", icon: AlertCircle, badge: "cover" },
  templates: { to: "/manager/shift-templates", label: "Templates", icon: LayoutTemplate },
  employees: { to: "/manager/employees", label: "Employees", icon: Users },
  reports: { to: "/manager/reports", label: "Reports", icon: BarChart3 },
  timesheets: { to: "/manager/timesheets", label: "Timesheets", icon: Timer },
  stores: { to: "/manager/stores", label: "Stores", icon: Store },
  availability: { to: "/availability", label: "Availability", icon: CalendarCheck },
  requests: { to: "/requests", label: "Requests", icon: Inbox, badge: "requests" },
  notifications: { to: "/notifications", label: "Notifications", icon: Bell, badge: "notifications" },
  settings: { to: "/settings", label: "Settings", icon: Settings },
  admin: { to: "/admin", label: "Overview", icon: Shield, end: true },
  adminBusinesses: { to: "/admin/businesses", label: "Businesses", icon: Building2 },
  adminPeople: { to: "/admin/people", label: "People", icon: Users },
  adminActivity: { to: "/admin/activity", label: "Activity", icon: History },
  adminAnnounce: { to: "/admin/announce", label: "Announcements", icon: Megaphone },
  adminSystem: { to: "/admin/system", label: "System", icon: Server },
} satisfies Record<string, NavItem>;

// Sidebar groups for desktop
// Stores and categories: "Stores" (the business's word) for owners, who manage both; "Categories" for store managers
const storesItem = (isOwner?: boolean): NavItem => ({ ...item.stores, label: isOwner ? term.Stores : "Categories" });

export function sidebarGroups({ isOwner, isManager, isAssistantManager, isSystemAdmin }: NavAccess): NavGroup[] {
  if (isSystemAdmin) {
    return [
      { items: [item.admin] },
      { label: "Manage", items: [item.adminBusinesses, item.adminPeople] },
      { label: "Watch", items: [item.adminActivity, item.adminAnnounce, item.adminSystem] },
    ];
  }
  if (isManager) {
    return [
      { items: [item.managerHome, item.requests] },
      { label: "Schedule", items: [item.rotaBuilder, item.calendar, item.cover, item.shiftPot, item.templates] },
      { label: "Team", items: [item.employees, storesItem(isOwner), item.timesheets, item.holidays, item.reports] },
      { label: "Me", items: [{ ...item.home, label: "My week" }, item.myShifts, item.availability] },
    ];
  }
  if (isAssistantManager) {
    return [
      { items: [item.home, item.myShifts, item.availability] },
      { label: "Schedule", items: [item.calendar, item.cover, item.shiftPot] },
      { label: "Team", items: [item.employees, item.holidays, item.reports] },
    ];
  }
  return [{ items: [item.home, item.myShifts, item.calendar, item.shiftPot, item.holidays, item.availability] }];
}

export const sidebarFooter: NavItem[] = [item.notifications, item.settings];

// Phone tab bar: four main tabs, everything else under More
export function mobileTabs({ isOwner, isManager, isAssistantManager, isSystemAdmin }: NavAccess): { tabs: NavItem[]; more: NavItem[] } {
  if (isSystemAdmin) {
    return { tabs: [item.admin, item.adminBusinesses, item.adminPeople, item.adminActivity], more: [item.adminAnnounce, item.adminSystem, item.settings] };
  }
  if (isManager) {
    return {
      tabs: [item.managerHome, { ...item.rotaBuilder, label: "Rota" }, item.requests, { ...item.employees, label: "Team" }],
      more: [item.timesheets, storesItem(isOwner), item.calendar, item.cover, item.shiftPot, item.holidays, item.templates, item.reports, { ...item.home, label: "My week" }, item.myShifts, item.availability, item.notifications, item.settings],
    };
  }
  if (isAssistantManager) {
    return {
      tabs: [item.home, { ...item.myShifts, label: "Schedule" }, { ...item.cover, label: "Cover" }, { ...item.employees, label: "Team" }],
      more: [item.calendar, item.shiftPot, item.holidays, item.reports, item.availability, item.notifications, item.settings],
    };
  }
  return {
    tabs: [item.home, { ...item.myShifts, label: "Schedule" }, item.shiftPot, item.holidays],
    more: [item.calendar, item.availability, item.notifications, item.settings],
  };
}

// How the signed-in person's role is shown under their name
export function roleLabel(role: string | undefined, isAssistantManager: boolean) {
  if (role === "OWNER") return "Owner";
  if (role === "MANAGER") return `${term.Store} manager`;
  if (role === "SYSTEM_ADMIN") return "System admin";
  return isAssistantManager ? "Assistant manager" : "Team member";
}

// Every screen this person can open, for search
export function allNavItems(access: NavAccess): NavItem[] {
  const seen = new Set<string>();
  return [...sidebarGroups(access).flatMap((g) => g.items), ...(access.isSystemAdmin ? [item.settings] : sidebarFooter)].filter((i) => {
    if (seen.has(i.to)) return false;
    seen.add(i.to);
    return true;
  });
}

// Someone's own sidebar: each group's pages in their order (pages they haven't placed, e.g. new ones,
// keep their usual place after those they have), with hidden pages marked
export function applyNavLayout(groups: NavGroup[], layout: { order: string[]; hidden: string[] } | null | undefined) {
  const hidden = new Set(layout?.hidden ?? []);
  const rank = new Map((layout?.order ?? []).map((to, i) => [to, i]));
  return groups.map((g) => ({
    ...g,
    items: g.items
      .map((it, i) => ({ it, key: rank.get(it.to) ?? 1000 + i }))
      .sort((a, b) => a.key - b.key)
      .map(({ it }) => ({ ...it, hidden: hidden.has(it.to) })),
  }));
}
