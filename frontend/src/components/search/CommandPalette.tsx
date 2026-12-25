import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  CheckCheck,
  Clock,
  CornerDownLeft,
  ExternalLink,
  HelpCircle,
  Info,
  KeyRound,
  Layers,
  LayoutTemplate,
  LogOut,
  MapPin,
  Moon,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Sun,
  Terminal,
  UserPlus,
  Users,
  LifeBuoy,
} from "lucide-react";
import { openSupport, useSupportConfig } from "../../lib/support";
import { useBackToClose } from "../../phone/sheet";
import clsx from "clsx";
import { useOverlays } from "../../lib/overlays";
import { allNavItems } from "../../lib/navigation";
import { matchesWords, splitDate } from "../../lib/searchMatch";
import { COMMANDS, matchCommand, suggestCommands, type Access, type CommandDef } from "../../lib/search/commands";
import { useTheme } from "../../lib/theme";
import { useFeatures } from "../../hooks/useFeatures";
import { usePermissions } from "../../hooks/usePermissions";
import { useUsers } from "../../hooks/useUsers";
import { useRotas } from "../../hooks/useRotas";
import { useLocations } from "../../hooks/useLocations";
import { useShiftTemplates } from "../../hooks/useShiftTemplates";
import { toast } from "../ui/Toast";
import { useStoreView } from "../../hooks/useStoreView";
import { useTabStores } from "../../hooks/useTabStores";
import { useApprovedHolidays } from "../../hooks/useHolidays";
import { useMarkAllRead } from "../../hooks/useNotifications";
import { useLogout } from "../../hooks/useAuth";
import { useAuthStore } from "../../stores/authStore";
import * as shiftApi from "../../api/shift.api";
import { Avatar } from "../ui/Avatar";
import { formatRange, toDateString } from "../../lib/dateUtils";
import { formatDuration, shiftHours } from "../../lib/time";
import { STAFF_ROLES } from "../../types";
import { useCommandPlan, type Plan, type PlanChoice } from "./useCommandPlan";
import { Key, QuickKey, SearchHelp } from "./SearchHelp";
import { formatLength, minutesBetween, parseTimeRange } from "../../lib/search/parse";
import { term } from "../../lib/terms";

type Kind = "command" | "choice" | "suggest" | "answer" | "recent" | "date" | "shift" | "person" | "action" | "template" | "rota" | "store" | "page";
interface Result {
  id: string;
  kind: Kind;
  label: string;
  sub?: string;
  icon?: React.ReactNode;
  run: () => void;
  // How to repeat it from Recent: a link, a person, or an action by id
  recall?: Recall;
  // Fills the box instead of running (picking between people, starting a command)
  fill?: string;
  // A command's quick key, shown as a badge
  quickKey?: string;
  // What ↵ does on it, and the heading it's listed under (for a command's choices)
  action?: string;
  group?: string;
}
type Recall = { label: string; sub?: string; to?: string; personId?: string; action?: string };

const SECTIONS: { kind: Kind; label: string }[] = [
  { kind: "command", label: "Command" },
  { kind: "answer", label: "Answer" },
  { kind: "choice", label: "Pick one" },
  { kind: "suggest", label: "Commands" },
  { kind: "recent", label: "Recent" },
  { kind: "date", label: "Day" },
  { kind: "shift", label: "Shifts" },
  { kind: "person", label: "People" },
  { kind: "action", label: "Actions" },
  { kind: "template", label: "Shift templates" },
  { kind: "rota", label: "Rotas" },
  { kind: "store", label: term.Stores },
  { kind: "page", label: "Go to" },
];
const RECENT_KEY = "searchRecent";
const HISTORY_KEY = "searchHistory";
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? "⌘" : "Ctrl";

function readList<T>(key: string, max: number): T[] {
  try {
    return (JSON.parse(localStorage.getItem(key) || "[]") as T[]).slice(0, max);
  } catch {
    return [];
  }
}
function writeList(key: string, list: unknown[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Not remembered this time
  }
}

const icon = (Icon: typeof Search, cls = "text-fg-3") => <Icon className={clsx("h-4 w-4", cls)} />;
const dayLabel = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const DAY_WORDS = ["today", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december", "next week", "this week", "last week", "last month", "this month"];

// ⌘K / Ctrl+K. Find anything (people, days, rotas, stores, templates, screens), ask quick questions
// ("on fri", "hours tom nov") and do things with short commands ("add tom fri 9-5"). "?" explains it all.
export function CommandPalette() {
  const open = useOverlays((s) => s.searchOpen);
  const setOpen = useOverlays((s) => s.setSearchOpen);
  const openPerson = useOverlays((s) => s.openPerson);
  const openAddShift = useOverlays((s) => s.openAddShift);
  const navigate = useNavigate();
  const me = useAuthStore((s) => s.user);
  const role = me?.role;
  const { isOwner, isManager, isAssistantManager, canManageStaff, canEditStoreId } = usePermissions();
  const theme = useTheme((s) => s.choice);
  const setTheme = useTheme((s) => s.setChoice);
  const markAllRead = useMarkAllRead();
  const { data: support } = useSupportConfig();
  const logout = useLogout();
  const { data: people } = useUsers(STAFF_ROLES, canManageStaff && open);
  const { data: rotas } = useRotas();
  const { data: stores } = useLocations();
  const { data: templates } = useShiftTemplates();
  const { setGlobalStore, setLocalStore, globalId: sharedStore, globalStore, locked: tabLocked, lockedElsewhere, popOut } = useStoreView();
  // A tab opened for one store works only on it; a store open in its own tab is worked on there
  const { allowsId } = useTabStores();
  const notHereNote = tabLocked ? `This tab works only on ${globalStore?.name ?? `one ${term.store}`}` : "Open in another tab";
  const [query, setQuery] = useState("");
  // null: the default row (the command, or its first choice while it still needs one)
  const [picked, setActive] = useState<number | null>(null);
  const [recent, setRecent] = useState<Recall[]>(() => readList<Recall>(RECENT_KEY, 5));
  const [history, setHistory] = useState<string[]>(() => readList<string>(HISTORY_KEY, 30));
  // Where ↑ is in what was typed before (-1: not looking back)
  const [back, setBack] = useState(-1);
  // A risky command waiting for its second ↵
  const [armed, setArmed] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const { has } = useFeatures();
  const access: Access = useMemo(
    () => ({
      isOwner,
      isManager,
      isAssistantManager,
      canManageStaff,
      booksHolidays: role === "EMPLOYEE" || role === "MANAGER",
      multiStore: (stores?.length ?? 0) > 1,
      isSystemAdmin: role === "SYSTEM_ADMIN",
      hasReports: has("REPORTS"),
    }),
    [isOwner, isManager, isAssistantManager, canManageStaff, role, stores, has],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useOverlays.getState().searchOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  // Start fresh next time it opens
  useEffect(() => {
    if (!open) {
      setQuery("");
      setActive(null);
      setBack(-1);
      setArmed(null);
    } else {
      setRecent(readList<Recall>(RECENT_KEY, 5));
      setHistory(readList<string>(HISTORY_KEY, 30));
    }
  }, [open]);

  const type = (text: string) => {
    setQuery(text);
    setActive(null);
    setArmed(null);
    setBack(-1);
  };
  const close = () => setOpen(false);

  // Real names in examples, so they work when tried
  const sample = useMemo(() => {
    const names = (people ?? []).filter((p) => p.active !== false).map((p) => p.firstName.toLowerCase());
    const storeNames = (stores ?? []).map((s) => s.name.toLowerCase());
    const tpl = (templates ?? []).map((t) => t.name.toLowerCase());
    const swaps: [RegExp, string | undefined][] = [
      [/\btom\b/g, names[0]],
      [/\bmegan\b/g, names[1] ?? names[0]],
      [/@meg\b/g, names[1] ? `@${names[1].slice(0, 3)}` : undefined],
      [/@ben\b/g, names[2] ? `@${names[2]}` : undefined],
      [/\bormskirk\b/g, storeNames[1] ?? storeNames[0]],
      [/#orm\b/g, storeNames[1] ? `#${storeNames[1].slice(0, 3)}` : undefined],
      [/\beuxton\b/g, storeNames[2] ?? storeNames[0]],
      [/\beux\b/g, storeNames[2]?.slice(0, 3)],
      [/\bearly\b/g, tpl[0]],
      [/\blate\b/g, tpl[2] ?? tpl[1]],
    ];
    return (text: string) => swaps.reduce((t, [re, to]) => (to ? t.replace(re, to) : t), text);
  }, [people, stores, templates]);

  // ---------- Commands ----------
  const scope = query.startsWith("?") ? "help" : query.startsWith("/") ? "commands" : query.startsWith("@") ? "people" : query.startsWith("#") ? "stores" : null;
  const match = useMemo(() => (scope ? null : matchCommand(query, access)), [query, access, scope]);
  const plan = useCommandPlan(match, { people: people ?? [], stores: stores ?? [], templates: templates ?? [], rotas: rotas ?? [] }, close);

  // ---------- Plain search ----------
  const plainQuery = scope === "people" || scope === "stores" ? query.slice(1) : query;
  const { date, rest } = useMemo(() => splitDate(plainQuery), [plainQuery]);
  const ds = !match && date && !isNaN(date.getTime()) ? toDateString(date) : null;

  // The day's shifts: everyone's for managers, their own for staff
  const { data: dayShifts } = useQuery({
    queryKey: canManageStaff ? ["allShifts", ds, ds, ""] : ["myShifts", ds, ds],
    queryFn: () => (canManageStaff ? shiftApi.getAllShifts(ds!, ds!) : shiftApi.getMyShifts(ds!, ds!)),
    enabled: open && !!ds,
  });
  const { data: dayHolidays } = useApprovedHolidays(ds ?? undefined, ds ?? undefined, open && !!ds);

  const remember = (r: Recall) => {
    const next = [r, ...recent.filter((x) => x.label !== r.label)].slice(0, 5);
    setRecent(next);
    writeList(RECENT_KEY, next);
  };
  const rememberTyped = (text: string) => {
    const t = text.trim();
    if (!t) return;
    const next = [t, ...history.filter((x) => x !== t)].slice(0, 30);
    setHistory(next);
    writeList(HISTORY_KEY, next);
  };

  // Things to do, found by name or a keyword. "tip" teaches the quicker way to type it.
  const goTo = (to: string) => () => {
    navigate(to);
    setOpen(false);
  };
  const actions: (Result & { keywords: string; tip?: string })[] = [
    ...(canManageStaff
      ? [
          { id: "a-add-shift", kind: "action" as const, label: "Add a shift", keywords: "additional extra one-off open shift create", tip: "add tom fri 9-5", icon: icon(Plus), run: () => openAddShift({}) },
          { id: "a-cover", kind: "action" as const, label: "Find cover for open shifts", keywords: "shifts to cover open unfilled", tip: "assign sat to tom", icon: icon(AlertCircle), run: goTo("/manager/shifts-to-cover") },
          { id: "a-requests", kind: "action" as const, label: "Approve requests", keywords: "approvals holidays pending decide", tip: "approve all", icon: icon(CheckCheck), run: goTo("/requests") },
        ]
      : []),
    ...(isManager
      ? [
          { id: "a-new-rota", kind: "action" as const, label: "New rota", keywords: "create rota schedule build", tip: "new rota", icon: icon(CalendarPlus), run: goTo("/manager/rota-builder?new=1") },
          { id: "a-add-employee", kind: "action" as const, label: "Add employee", keywords: "new staff person hire create user", tip: "new person", icon: icon(UserPlus), run: goTo("/manager/employees?add=1") },
        ]
      : []),
    ...(access.booksHolidays
      ? [{ id: "a-holiday", kind: "action" as const, label: "Request holiday", keywords: "time off leave annual book days", tip: "holiday 22-24 dec", icon: icon(Sun), run: goTo("/holidays?request=1") }]
      : []),
    ...(support?.enabled
      ? [{ id: "a-report", kind: "action" as const, label: "Report a problem", keywords: "bug broken issue help support feedback not working error", icon: icon(LifeBuoy), run: () => { setOpen(false); openSupport(); } }]
      : []),
    { id: "a-read", kind: "action" as const, label: "Mark all notifications read", keywords: "clear notifications alerts", tip: "read all", icon: icon(Bell), run: () => { markAllRead.mutate(); setOpen(false); } },
    { id: "a-feed", kind: "action" as const, label: "Add my shifts to my calendar", keywords: "calendar feed google apple outlook ics subscribe", icon: icon(CalendarDays), run: goTo("/settings#calendar") },
    ...(isManager ? [{ id: "a-rota-length", kind: "action" as const, label: "Change how long rotas are", keywords: "rota length weeks default settings", icon: icon(CalendarRange), run: goTo("/settings#rotas") }] : []),
    { id: "a-alerts", kind: "action" as const, label: "Phone notification settings", keywords: "alerts push notifications mute", icon: icon(Bell), run: goTo("/settings#notifications") },
    { id: "a-profile", kind: "action" as const, label: "Edit my profile", keywords: "name phone number me", icon: icon(Pencil), run: goTo("/settings#profile") },
    { id: "a-password", kind: "action" as const, label: "Change my password", keywords: "password security", icon: icon(KeyRound), run: goTo("/settings#password") },
    theme === "dark"
      ? { id: "a-light", kind: "action" as const, label: "Switch to light mode", keywords: "theme appearance light day", tip: "theme light", icon: icon(Sun), run: () => { setTheme("light"); setOpen(false); } }
      : { id: "a-dark", kind: "action" as const, label: "Switch to dark mode", keywords: "theme appearance dark night", tip: "theme dark", icon: icon(Moon), run: () => { setTheme("dark"); setOpen(false); } },
    { id: "a-logout", kind: "action" as const, label: "Sign out", keywords: "log out logout exit", icon: icon(LogOut), run: () => { setOpen(false); logout.mutate(); } },
  ].map((a) => ({ ...a, sub: a.tip ? `Quicker: type ${sample(a.tip)}` : undefined, recall: { label: a.label, sub: "Action", action: a.id } }));

  const results = useMemo((): Result[] => {
    const q = plainQuery.trim();
    const go = (to: string) => () => {
      navigate(to);
      setOpen(false);
    };
    const out: Result[] = [];
    const navAccess = { isOwner: role === "OWNER", isManager, isAssistantManager, isSystemAdmin: role === "SYSTEM_ADMIN", has };
    const startCommand = (d: CommandDef): Result => ({
      id: `cmd-${d.id}`,
      kind: "suggest",
      label: d.label,
      sub: d.syntax,
      icon: icon(Terminal, "text-iris"),
      quickKey: d.key,
      fill: `${d.verbs[0]} `,
      run: () => undefined,
    });

    // "?" is the cheat sheet (shown instead of results); "/" lists every command
    if (scope === "help") return [];
    if (scope === "commands") {
      const f = query.slice(1).trim().toLowerCase();
      return COMMANDS.filter((d) => d.can(access) && (!f || d.verbs.some((v) => v.startsWith(f)) || d.key === f || matchesWords(d.label, f))).map(startCommand);
    }

    // A command: its card first, then anything to pick between
    if (match && plan) {
      out.push({ id: `command-${match.def.id}`, kind: match.def.ask ? "answer" : "command", label: plan.title, run: () => undefined, quickKey: match.def.key });
      for (const c of plan.choices ?? []) out.push(choiceResult(c));
      // Only the command word so far: other things it could mean too
      if (match.rest) return out;
    }

    // Recent picks when nothing's typed
    if (!q && !scope) {
      for (const r of recent) {
        out.push({
          id: `recent-${r.label}`,
          kind: "recent",
          label: r.label,
          sub: r.sub,
          icon: icon(Clock),
          run: () => {
            if (r.personId) openPerson(r.personId);
            else if (r.to) go(r.to)();
            else if (r.action) actions.find((a) => a.id === r.action)?.run();
          },
        });
      }
    }

    // A half-typed command word: the commands it could be
    if (!match && !scope) for (const d of suggestCommands(q, access).slice(0, 4)) out.push(startCommand(d));

    // A length of time: "9:30-17:15"
    const asTime = !scope && q && !q.includes(" ") ? parseTimeRange(q) : null;
    if (asTime) {
      out.push({
        id: "time",
        kind: "answer",
        label: `${asTime.start}–${asTime.end} is ${formatLength(minutesBetween(asTime.start, asTime.end))}`,
        sub: canManageStaff ? `↵ add a shift at these times` : undefined,
        icon: icon(Clock, "text-iris"),
        run: () => (canManageStaff ? openAddShift({ startTime: asTime.start, endTime: asTime.end }) : setOpen(false)),
      });
    }

    // A day: who's on, or your own shift
    if (ds && date && !scope) {
      const on = (dayShifts ?? []).filter((s) => s.date.slice(0, 10) === ds && s.crossStoreStatus !== "PENDING" && (canManageStaff || s.userId === me?.id));
      const off = (dayHolidays ?? []).filter((h) => h.date.slice(0, 10) === ds && h.status === "APPROVED");
      const sub = canManageStaff
        ? `${new Set(on.filter((s) => s.userId).map((s) => s.userId)).size} on · ${on.filter((s) => !s.userId).length} open · ${off.length} on holiday`
        : on.length
          ? `You're on ${on.map((s) => `${s.startTime}–${s.endTime}`).join(", ")}`
          : off.some((h) => h.userId === me?.id)
            ? "You're on holiday"
            : "You're not working";
      if (!rest) {
        out.push({
          id: `date-${ds}`,
          kind: "date",
          label: date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
          sub: dayShifts ? sub : "Open in the calendar",
          icon: icon(CalendarDays, "text-iris"),
          run: go(`/calendar?view=day&date=${ds}`),
          recall: { label: dayLabel(date), sub: "Calendar", to: `/calendar?view=day&date=${ds}` },
        });
        if (canManageStaff) {
          out.push({ id: `add-${ds}`, kind: "action", label: `Add a shift on ${dayLabel(date)}`, sub: `Quicker: type ${sample(`add tom ${q} 9-5`)}`, icon: icon(Plus), run: () => openAddShift({ date: ds }) });
        }
      }
    }

    // People, and with a day, their shifts that day
    const personQuery = scope === "people" ? q : rest || (ds ? "" : q);
    const found =
      canManageStaff && personQuery && scope !== "stores"
        ? (people ?? []).filter((p) => matchesWords(`${p.firstName} ${p.lastName} ${p.email}`, personQuery)).slice(0, scope === "people" ? 10 : 6)
        : canManageStaff && scope === "people"
          ? (people ?? []).filter((p) => p.active !== false).slice(0, 10)
          : [];
    if (ds && date && found.length) {
      for (const p of found.slice(0, 4)) {
        const theirs = (dayShifts ?? []).filter((s) => s.userId === p.id && s.date.slice(0, 10) === ds);
        const away = (dayHolidays ?? []).find((h) => h.userId === p.id && h.status === "APPROVED" && h.date.slice(0, 10) === ds);
        out.push({
          id: `shift-${p.id}-${ds}`,
          kind: "shift",
          label: `${p.firstName} ${p.lastName} · ${dayLabel(date)}`,
          sub: !dayShifts
            ? "Loading…"
            : away
              ? "On holiday"
              : theirs.length
                ? theirs.map((s) => `${s.startTime}–${s.endTime} (${formatDuration(shiftHours(s.startTime, s.endTime))})${s.location ? ` at ${s.location}` : ""}`).join(", ")
                : "Not working",
          icon: <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} size="xs" />,
          run: go(`/calendar?view=day&date=${ds}`),
        });
      }
    }
    if (!ds) {
      for (const p of found) {
        out.push({
          id: `person-${p.id}`,
          kind: "person",
          label: `${p.firstName} ${p.lastName}`,
          sub: [p.location?.name, p.active === false ? "Deactivated" : null].filter(Boolean).join(" · ") || undefined,
          icon: <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} size="xs" />,
          run: () => openPerson(p.id),
          recall: { label: `${p.firstName} ${p.lastName}`, sub: "Person", personId: p.id },
        });
      }
      // One clear match: what you can do for them, and the commands that do it
      if (found.length === 1) {
        const p = found[0];
        const first = p.firstName.toLowerCase();
        const canEdit = canEditStoreId(p.locationId);
        out.push({ id: `p-add-${p.id}`, kind: "action", label: `Add a shift for ${p.firstName}`, sub: `Quicker: type add ${first} fri 9-5`, icon: icon(Plus), run: () => openAddShift({ userId: p.id }) });
        out.push({ id: `p-next-${p.id}`, kind: "action", label: `${p.firstName}'s next shift`, sub: `Or type: next ${first}`, icon: icon(Clock), fill: `next ${first}`, run: () => undefined });
        if (isManager || isAssistantManager) out.push({ id: `p-hours-${p.id}`, kind: "action", label: `${p.firstName}'s hours this week`, sub: `Or type: hours ${first} nov`, icon: icon(BarChart3), fill: `hours ${first}`, run: () => undefined });
        if (canEdit) {
          out.push({ id: `p-edit-${p.id}`, kind: "action", label: `Edit ${p.firstName} ${p.lastName}`, sub: `Or type: edit ${first}`, icon: icon(Pencil), run: go(`/manager/employees?person=${p.id}`) });
          out.push({ id: `p-reset-${p.id}`, kind: "action", label: `Reset ${p.firstName}'s password`, sub: `Or type: reset ${first}`, icon: icon(KeyRound), run: go(`/manager/employees?reset=${p.id}`) });
        }
      }
    }
    if (scope === "people") return SECTIONS.flatMap((sec) => out.filter((r) => r.kind === sec.kind));

    // Actions by name
    if (q && !scope) for (const a of actions) if (matchesWords(`${a.label} ${a.keywords}`, q)) out.push(a);

    // Shift templates by name or times: start a shift from one, or edit it
    if (canManageStaff && q && !ds && !scope) {
      const matched = (templates ?? [])
        .filter((t) => (!t.locationId || allowsId(t.locationId)) && matchesWords(`${t.name} ${t.startTime} ${t.endTime} template`, q))
        .slice(0, 4);
      for (const t of matched) {
        out.push({
          id: `tpl-${t.id}`,
          kind: "template",
          label: t.name,
          sub: `${t.startTime}–${t.endTime} · ${formatDuration(shiftHours(t.startTime, t.endTime))} · ${t.location?.name ?? `All ${term.stores}`} · starts a new shift`,
          icon: icon(LayoutTemplate, "text-iris"),
          run: () => openAddShift({ startTime: t.startTime, endTime: t.endTime, location: t.location?.name, notes: t.notes ?? undefined }),
        });
      }
      if (matched.length === 1 && isManager) {
        const t = matched[0];
        out.push({ id: `tpl-edit-${t.id}`, kind: "template", label: `Edit the ${t.name} template`, sub: `Or type: edit ${t.name.toLowerCase()}`, icon: icon(Pencil), run: go(`/manager/shift-templates?edit=${t.id}`) });
      }
    }

    // Rotas by name, store, status or a day they cover
    if (isManager && q && !scope) {
      const matched = (rotas ?? [])
        .filter((r) => {
          const text = `${r.name ?? ""} ${r.location?.name ?? ""} ${r.status === "DRAFT" ? "draft" : "published"} rota ${formatRange(r.startDate, r.endDate)}`;
          const covers = ds ? r.startDate.slice(0, 10) <= ds && r.endDate.slice(0, 10) >= ds : false;
          return covers || (!ds && matchesWords(text, q));
        })
        .slice(0, 4);
      for (const r of matched) {
        const draft = r.status === "DRAFT" && canEditStoreId(r.locationId);
        const label = r.name ? `${r.name} · ${formatRange(r.startDate, r.endDate)}` : formatRange(r.startDate, r.endDate);
        const to = draft ? `/manager/rota-builder?rota=${r.id}` : `/calendar?view=week&date=${r.startDate.slice(0, 10)}`;
        // A rota at another store shows that store on the screen it opens (not the sidebar's).
        // One at a store open in another tab is looked at there, so two tabs don't edit it, and a
        // tab opened for one store only opens that store's rotas.
        const elsewhere = !allowsId(r.locationId);
        const openRota = () => {
          if (elsewhere) {
            setOpen(false);
            toast(tabLocked ? notHereNote : `${r.location?.name ?? `That ${term.store}`} is open in another tab`, "info");
            return;
          }
          if (r.locationId) setLocalStore(draft ? "rota" : "calendar", r.locationId);
          go(to)();
        };
        out.push({
          id: `rota-${r.id}`,
          kind: "rota",
          label,
          sub: `${r.location?.name ?? `All ${term.stores}`} · ${elsewhere ? notHereNote : r.status === "DRAFT" ? "Draft, opens in the rota builder" : "Published, opens in the calendar"}`,
          icon: icon(CalendarRange),
          run: openRota,
          recall: { label, sub: "Rota", to },
        });
      }
    }

    // Stores: their calendar, team and hours
    const storeQuery = q;
    if (canManageStaff && (storeQuery || scope === "stores") && !ds && (stores?.length ?? 0) > 1) {
      // The sidebar's store (not in a locked tab, and not a store another tab is locked to)
      const switchGlobal = (id: string | null) => () => {
        setGlobalStore(id);
        setOpen(false);
      };
      // One screen showing a store, leaving the sidebar's alone
      const showOn = (screenKey: string, id: string, to: string) => () => {
        setLocalStore(screenKey, id);
        go(to)();
      };
      if (!tabLocked && storeQuery && matchesWords(`all ${term.stores} everywhere`, storeQuery)) {
        out.push({ id: "store-all", kind: "store", label: `Show all ${term.stores}`, sub: `On every screen in this tab · or type: ${term.store} all`, icon: icon(Layers), run: switchGlobal(null) });
      }
      const hits = (stores ?? []).filter((s) => !storeQuery || matchesWords(s.name, storeQuery)).slice(0, scope === "stores" ? 6 : 2);
      for (const st of hits) {
        const word = st.name.toLowerCase();
        if (!tabLocked && !lockedElsewhere.has(st.id)) {
          out.push({
            id: `store-switch-${st.id}`,
            kind: "store",
            label: `Switch to ${st.name}`,
            sub: sharedStore === st.id ? "Showing now" : `Every screen in this tab · or type: ${term.store} ${word}`,
            icon: icon(MapPin, "text-iris"),
            run: switchGlobal(st.id),
          });
          out.push({ id: `store-tab-${st.id}`, kind: "store", label: `Open ${st.name} in a new tab`, sub: `Locked to it, beside this one · or type: tab ${word}`, icon: icon(ExternalLink), run: () => { setOpen(false); popOut(st.id); } });
        }
        // In a tab opened for another store: just offer it its own tab
        if (tabLocked && tabLocked !== st.id) {
          if (!lockedElsewhere.has(st.id)) {
            out.push({ id: `store-tab-${st.id}`, kind: "store", label: `Open ${st.name} in a new tab`, sub: notHereNote, icon: icon(ExternalLink), run: () => { setOpen(false); popOut(st.id); } });
          } else {
            out.push({ id: `store-elsewhere-${st.id}`, kind: "store", label: `${st.name} is open in another tab`, sub: notHereNote, icon: icon(ExternalLink), run: () => setOpen(false) });
          }
          continue;
        }
        if (lockedElsewhere.has(st.id)) {
          out.push({ id: `store-elsewhere-${st.id}`, kind: "store", label: `${st.name} is open in another tab`, sub: "Its calendar, team and hours are there", icon: icon(ExternalLink), run: () => setOpen(false) });
          continue;
        }
        out.push({ id: `store-cal-${st.id}`, kind: "store", label: `${st.name} calendar`, icon: icon(CalendarDays), run: showOn("calendar", st.id, "/calendar") });
        out.push({ id: `store-team-${st.id}`, kind: "store", label: `${st.name} team`, icon: icon(Users), run: showOn("employees", st.id, "/manager/employees") });
        if ((isManager || isAssistantManager) && has("REPORTS")) {
          out.push({ id: `store-hours-${st.id}`, kind: "store", label: `${st.name} hours`, sub: `Or type: hours at ${word}`, icon: icon(BarChart3), run: showOn("reports", st.id, "/manager/reports") });
        }
      }
    }
    if (scope === "stores") return SECTIONS.flatMap((sec) => out.filter((r) => r.kind === sec.kind));

    // Screens
    const pages = allNavItems(navAccess).filter((i) => !q || matchesWords(i.label, q) || (!ds && i.label.toLowerCase().includes(q.toLowerCase())));
    for (const i of pages.slice(0, q ? 6 : 10)) {
      const Icon = i.icon;
      out.push({ id: `page-${i.to}`, kind: "page", label: i.label, icon: <Icon className="h-4 w-4 text-fg-3" />, run: go(i.to), recall: { label: i.label, sub: "Screen", to: i.to } });
    }
    return SECTIONS.flatMap((sec) => out.filter((r) => r.kind === sec.kind));

    function choiceResult(c: PlanChoice): Result {
      return {
        id: `choice-${c.id}`,
        kind: "choice",
        label: c.label,
        sub: c.sub,
        icon: c.person ? <Avatar userId={c.person.id} firstName={c.person.firstName} lastName={c.person.lastName} size="xs" /> : icon(CornerDownLeft),
        fill: c.fill,
        action: c.action,
        group: c.group,
        run: c.run ?? (() => undefined),
      };
    }
    // `actions` is rebuilt with the same inputs below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, plainQuery, scope, match, plan, ds, rest, people, rotas, stores, templates, sharedStore, tabLocked, lockedElsewhere, allowsId, notHereNote, dayShifts, dayHolidays, recent, isManager, isAssistantManager, canManageStaff, role, theme, access, sample]);

  // A command that still needs something starts on its first choice, so ↵ picks it; not on
  // alternatives ("Or another shift that day") while it waits for the rest to be typed
  const firstChoice = results.findIndex((r) => r.kind === "choice" && !r.group?.startsWith("Or "));
  const active = Math.min(picked ?? (plan && !plan.ready && firstChoice > 0 ? firstChoice : 0), Math.max(0, results.length - 1));
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // ---------- Grey text: the rest of a word, or what to type next ----------
  const ghost = useMemo(() => {
    if (!query || query.length > 60) return { complete: "", hint: "" };
    const endsWithSpace = /\s$/.test(query);
    const words = query.trimEnd().split(/\s+/);
    const last = endsWithSpace ? "" : (words[words.length - 1] ?? "");
    // The command word itself: "ad" → "add"
    if (words.length === 1 && !endsWithSpace && !scope) {
      const s = suggestCommands(query, access)[0];
      const verb = s?.verbs.find((v) => v.startsWith(query.toLowerCase()) && v !== query.toLowerCase());
      if (s && verb) return { complete: verb.slice(query.length), hint: ` ${s.parts.join(" ")}` };
    }
    if (match) {
      if (last && last.length >= 1 && !/^[\d"@#]/.test(last)) {
        const lower = last.toLowerCase();
        // After a number it's a month ("4 ja" → january); after "at" or "#" a store
        const prev = (endsWithSpace ? words[words.length - 1] : words[words.length - 2]) ?? "";
        const months = DAY_WORDS.filter((w) => /^(january|february|march|april|june|july|august|september|october|november|december)$/.test(w));
        const vocab = [
          ...(/^\d{1,2}$/.test(prev) ? months : []),
          ...(/^(at|in)$/i.test(prev) ? (stores ?? []).map((s) => s.name.toLowerCase()) : []),
          ...(people ?? []).filter((p) => p.active !== false).map((p) => p.firstName.toLowerCase()),
          ...(stores ?? []).map((s) => s.name.toLowerCase()),
          ...(templates ?? []).map((t) => t.name.toLowerCase()),
          ...DAY_WORDS,
          "all",
          "open",
          "dark",
          "light",
          "system",
          "pdf",
          "csv",
        ];
        // A word that's already whole ("tom", "fri", "jan") isn't stretched into another ("tomorrow")
        const whole = new Set([...vocab, "mon", "tue", "wed", "thu", "fri", "sat", "sun", "tmrw", "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]);
        const hit = !whole.has(lower) && vocab.find((v) => v.startsWith(lower) && v !== lower && !v.includes(" "));
        if (hit) return { complete: hit.slice(last.length), hint: "" };
      }
      if (plan?.next && (endsWithSpace || !match.rest)) return { complete: "", hint: `${endsWithSpace ? "" : " "}${plan.next}` };
      return { complete: "", hint: "" };
    }
    // Plain search: finish the top result's name
    const top = results[0];
    if (top && ["person", "page", "template"].includes(top.kind) && top.label.toLowerCase().startsWith(query.toLowerCase()) && top.label.length > query.length) {
      return { complete: top.label.slice(query.length), hint: "" };
    }
    return { complete: "", hint: "" };
  }, [query, scope, match, plan, people, stores, templates, results, access]);

  useBackToClose(open, () => setOpen(false));

  if (!open) return null;

  const activeResult = results[active];
  const onCard = activeResult && (activeResult.kind === "command" || activeResult.kind === "answer") && activeResult.id.startsWith("command-");
  const armedNow = !!plan && onCard && armed === query;

  const runPlan = (p: Plan, alt = false) => {
    if (alt || !p.ready) {
      if (p.alt) {
        rememberTyped(query);
        p.alt.run();
      }
      return;
    }
    if (p.danger && armed !== query) {
      setArmed(query);
      return;
    }
    rememberTyped(query);
    p.run?.();
  };
  const run = (r: Result, alt = false) => {
    if (r.id.startsWith("command-") && plan) return runPlan(plan, alt);
    if (r.fill !== undefined) {
      type(r.fill);
      input.current?.focus();
      return;
    }
    if (r.recall) remember(r.recall);
    if (query.trim()) rememberTyped(query);
    r.run();
  };

  const accept = () => {
    if (ghost.complete) {
      type(`${query}${ghost.complete} `);
      return true;
    }
    return false;
  };

  const footer = (() => {
    if (scope === "help") return [["Esc", "close"], ["⌫", "back to search"]];
    if (plan && match) {
      if (armedNow) return [["↵", `again to ${plan.runLabel.toLowerCase()}`], ["Esc", "cancel"]];
      const hints: [string, string][] = [];
      if (activeResult?.kind === "choice") hints.push(["↵", activeResult.fill !== undefined ? "use this" : (activeResult.action ?? "choose")], ["↑↓", "move"]);
      else if (plan.ready && plan.run) hints.push(["↵", plan.runLabel]);
      else if (plan.alt) hints.push(["↵", plan.alt.label]);
      if (plan.ready && plan.keep && activeResult?.kind !== "choice") hints.push(["⇧↵", "change, keep editing"]);
      if (plan.alt && (plan.ready || activeResult?.kind === "choice")) hints.push([`${MOD} ↵`, plan.alt.label]);
      if (ghost.complete) hints.push(["Tab", "complete"]);
      if (!match.viaKey && match.def.key) hints.push([match.def.key, "quick key"]);
      hints.push(["?", "help"]);
      return hints;
    }
    const hints: [string, string][] = [["↵", "open"], ["↑↓", "move"]];
    if (ghost.complete) hints.push(["Tab", "complete"]);
    if (!query && history.length) hints.push(["↑", "earlier searches"]);
    hints.push(["/", "commands"], ["?", "help"]);
    return hints;
  })();

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-ink/40 px-3 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="flex max-h-[80dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-card border border-line bg-white shadow-pop animate-pop-in">
        <div className="flex items-center gap-3 border-b border-line px-4">
          {match ? (
            <Terminal className="h-[18px] w-[18px] flex-shrink-0 text-iris" aria-label="Command" />
          ) : (
            <Search className="h-[18px] w-[18px] flex-shrink-0 text-fg-3" />
          )}
          <div className="relative min-w-0 flex-1">
            {/* The grey text sits behind the typing, lined up with it */}
            <div aria-hidden data-ghost className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre text-[16px] md:text-[15px]">
              <span className="invisible">{query}</span>
              <span className="text-fg-3">{ghost.complete}</span>
              <span className="text-fg-3/60">{ghost.hint}</span>
            </div>
            <input
              ref={input}
              autoFocus
              value={query}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (armed) setArmed(null);
                  else setOpen(false);
                } else if (e.key === "Tab" && !e.shiftKey) {
                  if (accept()) e.preventDefault();
                  else if (activeResult?.fill !== undefined) {
                    e.preventDefault();
                    run(activeResult);
                  }
                } else if (e.key === "ArrowRight" && input.current?.selectionStart === query.length && ghost.complete) {
                  e.preventDefault();
                  accept();
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  if (back >= 0) {
                    const n = back - 1;
                    setBack(n);
                    setQuery(n >= 0 ? history[n] : "");
                  } else setActive(Math.min(results.length - 1, active + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  // Spotlight-style: ↑ in an empty box (or while looking back) brings back earlier searches
                  if ((!query || back >= 0) && active === 0 && back < history.length - 1) {
                    const n = back + 1;
                    setBack(n);
                    setQuery(history[n]);
                    setActive(null);
                  } else setActive(Math.max(0, active - 1));
                } else if (e.key === "Backspace" && scope === "help" && query === "?") {
                  // Leaves the cheat sheet
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  // ⇧↵: do it and stay, ready for the next change to the same thing
                  if (e.shiftKey && plan?.ready && plan.keep && (!activeResult || activeResult.id.startsWith("command-"))) {
                    rememberTyped(query);
                    plan.keep.run();
                    type(plan.keep.then);
                    return;
                  }
                  // ⌘/Ctrl+↵: the full form (or screen) for the command, wherever the highlight is
                  if ((e.metaKey || e.ctrlKey) && plan?.alt) {
                    rememberTyped(query);
                    plan.alt.run();
                  } else if (activeResult) run(activeResult);
                }
              }}
              role="combobox"
              aria-expanded="true"
              aria-controls="search-results"
              aria-autocomplete="list"
              aria-activedescendant={activeResult ? `search-${activeResult.id}` : undefined}
              placeholder={canManageStaff ? "Search, or type a command like “add” · ? for help" : "Search, or type a command like “holiday” · ? for help"}
              className="relative h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-fg-3"
            />
          </div>
          {scope && scope !== "help" && (
            <span className="rounded-md bg-iris-soft px-1.5 py-0.5 text-[11px] font-semibold text-iris-ink">{{ commands: "Commands", people: "People", stores: term.Stores }[scope]}</span>
          )}
          <button type="button" onClick={() => type(scope === "help" ? "" : "?")} className="hidden h-7 w-7 items-center justify-center rounded-md text-fg-3 hover:bg-line-soft hover:text-fg sm:flex" aria-label="How search works" title="How search works (?)">
            <HelpCircle className="h-4 w-4" />
          </button>
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium text-fg-3 sm:block">Esc</kbd>
        </div>
        <div ref={list} id="search-results" role="listbox" className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {scope === "help" ? (
            <SearchHelp access={access} mod={MOD} example={sample} onTry={(t) => { type(t); input.current?.focus(); }} />
          ) : (
            <>
              {results.length === 0 && (
                <p className="px-3 py-8 text-center text-[13px] text-fg-3">
                  Nothing matches “{query}”. Type <Key>/</Key> for commands or <Key>?</Key> for help.
                </p>
              )}
              {SECTIONS.flatMap((sec) => {
                const items = results.filter((r) => r.kind === sec.kind);
                if (!items.length) return [];
                // A command's choices can come under several headings ("Who gets it", "Or another open shift")
                const groups = sec.kind === "choice" ? [...new Set(items.map((r) => r.group ?? sec.label))].map((g) => ({ label: g, items: items.filter((r) => (r.group ?? sec.label) === g) })) : [{ label: sec.label, items }];
                return groups.map(({ label, items }) => (
                  <div key={`${sec.kind}-${label}`} role="group" aria-label={label}>
                    <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">{label}</div>
                    {items.map((r) => {
                      const i = results.indexOf(r);
                      if (r.id.startsWith("command-") && plan && match) {
                        return (
                          <CommandCard
                            key={r.id}
                            id={`search-${r.id}`}
                            i={i}
                            plan={plan}
                            def={match.def}
                            viaKey={match.viaKey}
                            active={i === active}
                            armed={armedNow}
                            onHover={() => i !== active && setActive(i)}
                            onRun={(alt) => run(r, alt)}
                            onKeep={
                              plan.ready && plan.keep
                                ? () => {
                                    rememberTyped(query);
                                    plan.keep!.run();
                                    type(plan.keep!.then);
                                    input.current?.focus();
                                  }
                                : undefined
                            }
                          />
                        );
                      }
                      return (
                        <div
                          key={r.id}
                          id={`search-${r.id}`}
                          data-i={i}
                          role="option"
                          aria-selected={i === active}
                          onMouseMove={() => i !== active && setActive(i)}
                          onClick={() => run(r)}
                          className={clsx("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5", i === active && "bg-line-soft")}
                        >
                          <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center">{r.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{r.label}</span>
                            {r.sub && <span className={clsx("tnum block truncate text-[12px] text-fg-3", r.kind === "suggest" && "font-mono")}>{r.sub}</span>}
                          </span>
                          {r.quickKey && <QuickKey k={r.quickKey} />}
                          {i === active &&
                            (r.action ? (
                              <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-md bg-iris px-2 py-1 text-[12px] font-semibold text-white">
                                {r.action} <CornerDownLeft className="h-3.5 w-3.5" />
                              </span>
                            ) : r.fill !== undefined ? (
                              <Key>Tab</Key>
                            ) : (
                              <CornerDownLeft className="h-3.5 w-3.5 flex-shrink-0 text-fg-3" />
                            ))}
                        </div>
                      );
                    })}
                  </div>
                ));
              })}
            </>
          )}
        </div>
        {/* Key hints only help with a keyboard; on a phone just the examples show */}
        <div className={clsx("flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-soft px-4 py-2.5 text-[12px] text-fg-3", query && "max-md:hidden")}>
          {!query ? (
            <>
              <span>Try</span>
              {(canManageStaff ? ["on fri", "add tom fri 9-5", "approve all", ...(has("REPORTS") ? ["hours last week"] : []), "?"] : ["next", "holiday 22-24 dec", "claim sat", "hours", "?"]).map((t) => (
                <button key={t} type="button" onClick={() => { type(sample(t)); input.current?.focus(); }} className="rounded-md bg-canvas px-1.5 font-mono font-medium text-fg-2 hover:text-fg">
                  {sample(t)}
                </button>
              ))}
            </>
          ) : (
            footer.map(([k, label]) => (
              <span key={`${k}-${label}`} className={clsx("inline-flex items-center gap-1", armedNow && "text-bad")}>
                <Key className={armedNow ? "border-bad/40 text-bad" : undefined}>{k}</Key> {label}
              </span>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// The command being typed: what it read, what's missing, and what ↵ will do
function CommandCard({
  id,
  i,
  plan,
  def,
  viaKey,
  active,
  armed,
  onHover,
  onRun,
  onKeep,
}: {
  id: string;
  i: number;
  plan: Plan;
  def: CommandDef;
  viaKey: boolean;
  active: boolean;
  armed: boolean;
  onHover: () => void;
  onRun: (alt: boolean) => void;
  onKeep?: () => void;
}) {
  const action = plan.ready && plan.run ? plan.runLabel : plan.alt?.label;
  return (
    <div
      id={id}
      data-i={i}
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      onClick={() => onRun(false)}
      className={clsx(
        "cursor-pointer rounded-xl border px-3 py-3 transition-colors",
        armed ? "border-bad/40 bg-bad-soft" : active ? "border-iris/30 bg-iris-soft/60" : "border-line-soft",
      )}
    >
      <div className="flex items-center gap-2.5">
        <span className={clsx("flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg", def.ask ? "bg-white text-iris" : "bg-iris text-white")}>
          {def.ask ? <Sparkles className="h-4 w-4" /> : <Terminal className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-fg">{plan.title}</span>
          <span className="block truncate font-mono text-[11px] text-fg-3">{viaKey ? `${def.key} = ${def.verbs[0]} · ` : ""}{def.syntax}</span>
        </span>
        {def.key && <QuickKey k={def.key} />}
      </div>

      {plan.answer && (
        <div className="mt-2.5 rounded-lg bg-white px-3 py-2.5">
          <div className="tnum text-[20px] font-semibold leading-tight tracking-[-0.02em] text-fg">{plan.answer[0]}</div>
          {plan.answer.slice(1).map((line, k) => (
            <div key={k} className="tnum mt-0.5 text-[13px] text-fg-2">
              {line}
            </div>
          ))}
        </div>
      )}

      {plan.fields.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {plan.fields.map((f) => (
            <span
              key={f.label}
              title={f.hint}
              className={clsx(
                "inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px]",
                f.state === "ok" && "border-line bg-white text-fg",
                f.state === "auto" && "border-line-soft bg-white/60 text-fg-2",
                f.state === "missing" && "border-dashed border-line-strong text-fg-3",
                f.state === "bad" && "border-bad/30 bg-bad-soft text-bad",
              )}
            >
              <span className="text-fg-3">{f.label}</span>
              <span className="truncate font-medium">{f.value ?? f.hint ?? "…"}</span>
              {f.state === "auto" && f.hint && <span className="hidden text-[11px] text-fg-3 sm:inline">· {f.hint}</span>}
              {f.state === "bad" && f.value && f.hint && <span className="text-[11px]">· {f.hint}</span>}
            </span>
          ))}
        </div>
      )}

      {plan.notes.length > 0 && (
        <ul className="mt-2 space-y-1">
          {plan.notes.map((n) => (
            <li key={n.text} className={clsx("flex items-start gap-1.5 text-[12px]", n.tone === "warn" ? "text-warn" : "text-fg-3")}>
              {n.tone === "warn" ? <AlertTriangle className="mt-px h-3.5 w-3.5 flex-shrink-0" /> : <Info className="mt-px h-3.5 w-3.5 flex-shrink-0" />}
              {n.text}
            </li>
          ))}
        </ul>
      )}

      {action && (
        <div className="mt-2.5 flex items-center justify-end gap-2 text-[12px]">
          {armed ? (
            <span className="font-medium text-bad">Press ↵ again to {plan.runLabel.toLowerCase()}</span>
          ) : (
            <>
              {onKeep && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onKeep();
                  }}
                  title="Shift+Enter"
                  className="rounded-md px-2 py-1 font-medium text-fg-2 hover:bg-white"
                >
                  Change and keep editing
                </button>
              )}
              {plan.ready && plan.alt && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRun(true);
                  }}
                  className="rounded-md px-2 py-1 font-medium text-fg-2 hover:bg-white"
                >
                  {plan.alt.label}
                </button>
              )}
              <span className={clsx("inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold", plan.ready ? (plan.danger ? "bg-bad text-white" : "bg-iris text-white") : "bg-white text-fg-2")}>
                {action} <CornerDownLeft className="h-3.5 w-3.5" />
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
