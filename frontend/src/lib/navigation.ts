import {
  Home,
  Hourglass,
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
  PanelTop,
  PoundSterling,
  Trash2,
  Server,
  CalendarCheck,
  Timer,
  Store,
  Tags,
  type LucideIcon,
} from "lucide-react";
import { term } from "./terms";
import type { Feature } from "./features";
import type { NavLayout } from "../types";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  // The matching SF Symbol, for the iPhone app's own tab bar
  symbol: string;
  // Which count to show beside it, if any
  badge?: "cover" | "holidays" | "requests" | "notifications";
  // Match the path exactly (for routes that are a prefix of others)
  end?: boolean;
  // Only for businesses with this on their plan
  feature?: Feature;
}

export interface NavGroup {
  // Stays the same when it's renamed, so new pages still find it
  id: string;
  label?: string;
  items: NavItem[];
}

export interface NavAccess {
  // Only owners manage stores
  isOwner?: boolean;
  isManager: boolean;
  isAssistantManager: boolean;
  isSystemAdmin: boolean;
  // Whether their plan includes something
  has: (feature: Feature) => boolean;
}

const onPlan = (has: NavAccess["has"]) => (i: NavItem) => !i.feature || has(i.feature);

const item = {
  managerHome: { to: "/manager", label: "Home", icon: Home, symbol: "house", end: true },
  home: { to: "/dashboard", label: "Home", icon: Home, symbol: "house" },
  myShifts: { to: "/my-shifts", label: "My shifts", icon: Clock, symbol: "clock" },
  calendar: { to: "/calendar", label: "Calendar", icon: Calendar, symbol: "calendar" },
  shiftPot: { to: "/shift-pot", label: "Shift pot", icon: ShoppingBag, symbol: "bag" },
  holidays: { to: "/holidays", label: "Holidays", icon: Sun, symbol: "sun.max", badge: "holidays" },
  rotaBuilder: { to: "/manager/rota-builder", label: "Rota builder", icon: CalendarPlus, symbol: "calendar.badge.plus" },
  cover: { to: "/manager/shifts-to-cover", label: "Shifts to cover", icon: AlertCircle, symbol: "exclamationmark.circle", badge: "cover" },
  templates: { to: "/manager/shift-templates", label: "Templates", icon: LayoutTemplate, symbol: "rectangle.3.group" },
  employees: { to: "/manager/employees", label: "Employees", icon: Users, symbol: "person.2" },
  roles: { to: "/manager/roles", label: "Roles", icon: Tags, symbol: "tag", feature: "ROLES" },
  reports: { to: "/manager/reports", label: "Reports", icon: BarChart3, symbol: "chart.bar", feature: "REPORTS" },
  timesheets: { to: "/manager/timesheets", label: "Timesheets", icon: Timer, symbol: "timer", feature: "TIMESHEETS" },
  stores: { to: "/manager/stores", label: "Stores", icon: Store, symbol: "storefront" },
  availability: { to: "/availability", label: "Availability", icon: CalendarCheck, symbol: "calendar.badge.checkmark", feature: "AVAILABILITY" },
  requests: { to: "/requests", label: "Requests", icon: Inbox, symbol: "tray", badge: "requests" },
  notifications: { to: "/notifications", label: "Notifications", icon: Bell, symbol: "bell", badge: "notifications" },
  settings: { to: "/settings", label: "Settings", icon: Settings, symbol: "gearshape" },
  admin: { to: "/admin", label: "Overview", icon: Shield, symbol: "shield", end: true },
  adminBusinesses: { to: "/admin/businesses", label: "Businesses", icon: Building2, symbol: "building.2" },
  adminPeople: { to: "/admin/people", label: "People", icon: Users, symbol: "person.2" },
  adminPlans: { to: "/admin/plans", label: "Plans and payments", icon: PoundSterling, symbol: "sterlingsign.circle" },
  adminBanners: { to: "/admin/banners", label: "Banners and closing", icon: PanelTop, symbol: "flag" },
  adminBin: { to: "/admin/bin", label: "Bin", icon: Trash2, symbol: "trash" },
  adminWaiting: { to: "/admin/waiting", label: "Waiting", icon: Hourglass, symbol: "hourglass" },
  adminActivity: { to: "/admin/activity", label: "Activity", icon: History, symbol: "clock.arrow.circlepath" },
  adminAnnounce: { to: "/admin/announce", label: "Announcements", icon: Megaphone, symbol: "megaphone" },
  adminSystem: { to: "/admin/system", label: "System", icon: Server, symbol: "server.rack" },
} satisfies Record<string, NavItem>;

// "Stores", in the business's own word, for owners
const storesItem = (isOwner?: boolean): NavItem[] => (isOwner ? [{ ...item.stores, label: term.Stores }] : []);

// Sidebar groups for desktop
export function sidebarGroups(access: NavAccess): NavGroup[] {
  return everyGroup(access).map((g) => ({ ...g, items: g.items.filter(onPlan(access.has)) }));
}

function everyGroup({ isOwner, isManager, isAssistantManager, isSystemAdmin }: NavAccess): NavGroup[] {
  if (isSystemAdmin) {
    return [
      { id: "top", items: [item.admin] },
      { id: "manage", label: "Manage", items: [item.adminBusinesses, item.adminPeople, item.adminPlans, item.adminWaiting] },
      { id: "tell", label: "Tell people", items: [item.adminAnnounce, item.adminBanners] },
      { id: "watch", label: "Watch", items: [item.adminActivity, item.adminSystem, item.adminBin] },
    ];
  }
  if (isManager) {
    return [
      { id: "top", items: [item.managerHome, item.requests] },
      { id: "schedule", label: "Schedule", items: [item.rotaBuilder, item.calendar, item.cover, item.shiftPot, item.templates] },
      { id: "team", label: "Team", items: [item.employees, item.roles, ...storesItem(isOwner), item.timesheets, item.holidays, item.reports] },
      { id: "me", label: "Me", items: [{ ...item.home, label: "My week" }, item.myShifts, item.availability] },
    ];
  }
  if (isAssistantManager) {
    return [
      { id: "top", items: [item.home, item.myShifts, item.availability] },
      { id: "schedule", label: "Schedule", items: [item.calendar, item.cover, item.shiftPot] },
      { id: "team", label: "Team", items: [item.employees, item.holidays, item.reports] },
    ];
  }
  return [{ id: "top", items: [item.home, item.myShifts, item.calendar, item.shiftPot, item.holidays, item.availability] }];
}

export const sidebarFooter: NavItem[] = [item.notifications, item.settings];

// Phone tab bar: four main tabs, everything else under More. On phones My shifts and Calendar are one
// Schedule (your shifts, or everyone's), so only one of them is listed.
export function mobileTabs(access: NavAccess): { tabs: NavItem[]; more: NavItem[] } {
  const { tabs, more } = everyTab(access);
  return { tabs, more: more.filter(onPlan(access.has)) };
}

function everyTab({ isOwner, isManager, isAssistantManager, isSystemAdmin }: NavAccess): { tabs: NavItem[]; more: NavItem[] } {
  if (isSystemAdmin) {
    return { tabs: [item.admin, item.adminBusinesses, item.adminPeople, item.adminActivity], more: [item.adminPlans, item.adminWaiting, item.adminAnnounce, item.adminBanners, item.adminSystem, item.adminBin, item.settings] };
  }
  if (isManager) {
    return {
      tabs: [item.managerHome, { ...item.rotaBuilder, label: "Rota" }, item.requests, { ...item.employees, label: "Team" }],
      more: [item.timesheets, item.roles, ...storesItem(isOwner), { ...item.calendar, label: "Schedule" }, item.cover, item.shiftPot, item.holidays, item.templates, item.reports, { ...item.home, label: "My week" }, item.availability, item.notifications, item.settings],
    };
  }
  if (isAssistantManager) {
    return {
      tabs: [item.home, { ...item.myShifts, label: "Schedule" }, { ...item.cover, label: "Cover" }, { ...item.employees, label: "Team" }],
      more: [item.shiftPot, item.holidays, item.reports, item.availability, item.notifications, item.settings],
    };
  }
  return {
    tabs: [item.home, { ...item.myShifts, label: "Schedule" }, item.shiftPot, item.holidays],
    more: [item.availability, item.notifications, item.settings],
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

export interface LaidOutGroup {
  id: string;
  // Blank for a category with no heading
  label: string;
  items: (NavItem & { hidden: boolean })[];
}

// Someone's own sidebar: their categories and the pages in each, with hidden pages marked. Pages they
// haven't placed (a new one, say) go at the end of their usual category.
export function applyNavLayout(groups: NavGroup[], layout: NavLayout | null | undefined): LaidOutGroup[] {
  const hidden = new Set(layout?.hidden ?? []);
  const mark = (it: NavItem) => ({ ...it, hidden: hidden.has(it.to) });
  if (!layout?.groups) {
    // The usual categories, each in their order
    const rank = new Map((layout?.order ?? []).map((to, i) => [to, i]));
    return groups.map((g) => ({
      id: g.id,
      label: g.label ?? "",
      items: g.items
        .map((it, i) => ({ it, key: rank.get(it.to) ?? 1000 + i }))
        .sort((a, b) => a.key - b.key)
        .map(({ it }) => mark(it)),
    }));
  }
  const waiting = new Map(groups.flatMap((g) => g.items.map((it) => [it.to, it] as const)));
  const out: LaidOutGroup[] = layout.groups.map((g) => ({
    id: g.id,
    label: g.label,
    items: g.items.flatMap((to) => {
      const it = waiting.get(to);
      waiting.delete(to);
      return it ? [mark(it)] : [];
    }),
  }));
  for (const g of groups) {
    const left = g.items.filter((it) => waiting.has(it.to)).map(mark);
    if (!left.length) continue;
    const home = out.find((o) => o.id === g.id);
    if (home) home.items.push(...left);
    else out.push({ id: g.id, label: g.label ?? "", items: left });
  }
  return out;
}

// What to save for a sidebar they've just changed. Pages they can't open for now (not on the plan, say) keep
// their place next to the page they followed, for when they're back.
export function toNavLayout(groups: LaidOutGroup[], before: NavLayout | null | undefined): NavLayout {
  const shown = new Set(groups.flatMap((g) => g.items.map((i) => i.to)));
  const next = groups.map((g) => ({ id: g.id, label: g.label.trim(), items: g.items.map((i) => i.to) }));
  for (const old of before?.groups ?? []) {
    old.items.forEach((to, i) => {
      if (shown.has(to)) return;
      const after = i > 0 ? next.find((g) => g.items.includes(old.items[i - 1])) : undefined;
      if (after) after.items.splice(after.items.indexOf(old.items[i - 1]) + 1, 0, to);
      else next.find((g) => g.id === old.id)?.items.unshift(to);
    });
  }
  return {
    order: next.flatMap((g) => g.items),
    hidden: [...groups.flatMap((g) => g.items.filter((i) => i.hidden).map((i) => i.to)), ...(before?.hidden ?? []).filter((to) => !shown.has(to))],
    groups: next,
  };
}
