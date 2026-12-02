import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  CheckCheck,
  Clock,
  CornerDownLeft,
  KeyRound,
  LogOut,
  MapPin,
  Moon,
  Pencil,
  Plus,
  Search,
  Sun,
  UserPlus,
  Users,
  BarChart3,
  AlertCircle,
  LayoutTemplate,
  Layers,
  ExternalLink,
} from "lucide-react";
import clsx from "clsx";
import { useOverlays } from "../../lib/overlays";
import { allNavItems } from "../../lib/navigation";
import { matchesWords, splitDate } from "../../lib/searchMatch";
import { useTheme } from "../../lib/theme";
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

type Kind = "date" | "shift" | "person" | "action" | "template" | "rota" | "store" | "page" | "recent";
interface Result {
  id: string;
  kind: Kind;
  label: string;
  sub?: string;
  icon?: React.ReactNode;
  run: () => void;
  // How to repeat it from Recent: a link, a person, or an action by id
  recall?: Recall;
}
type Recall = { label: string; sub?: string; to?: string; personId?: string; action?: string };

const SECTIONS: { kind: Kind; label: string }[] = [
  { kind: "recent", label: "Recent" },
  { kind: "date", label: "Day" },
  { kind: "shift", label: "Shifts" },
  { kind: "person", label: "People" },
  { kind: "action", label: "Actions" },
  { kind: "template", label: "Shift templates" },
  { kind: "rota", label: "Rotas" },
  { kind: "store", label: "Stores" },
  { kind: "page", label: "Go to" },
];
const RECENT_KEY = "searchRecent";

function readRecent(): Recall[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").slice(0, 5);
  } catch {
    return [];
  }
}

const icon = (Icon: typeof Search, cls = "text-fg-3") => <Icon className={clsx("h-4 w-4", cls)} />;
const dayLabel = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

// ⌘K / Ctrl+K: screens, people, days ("tomorrow", "14 dec"), someone's shifts on a day ("tom fri"),
// rotas, stores and actions ("new rota", "dark mode", "reset tom")
export function CommandPalette() {
  const open = useOverlays((s) => s.searchOpen);
  const setOpen = useOverlays((s) => s.setSearchOpen);
  const openPerson = useOverlays((s) => s.openPerson);
  const openAddShift = useOverlays((s) => s.openAddShift);
  const navigate = useNavigate();
  const me = useAuthStore((s) => s.user);
  const role = me?.role;
  const { isManager, isAssistantManager, canManageStaff, canEditStoreId } = usePermissions();
  const theme = useTheme((s) => s.choice);
  const setTheme = useTheme((s) => s.setChoice);
  const markAllRead = useMarkAllRead();
  const logout = useLogout();
  const { data: people } = useUsers(STAFF_ROLES, canManageStaff && open);
  const { data: rotas } = useRotas();
  const { data: stores } = useLocations();
  const { data: templates } = useShiftTemplates();
  const { setGlobalStore, setLocalStore, globalId: sharedStore, globalStore, locked: tabLocked, lockedElsewhere, popOut } = useStoreView();
  // A tab opened for one store works only on it; a store open in its own tab is worked on there
  const { allowsId } = useTabStores();
  const notHereNote = tabLocked ? `This tab works only on ${globalStore?.name ?? "one store"}` : "Open in another tab";
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<Recall[]>(readRecent);
  const list = useRef<HTMLDivElement>(null);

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
      setActive(0);
    } else setRecent(readRecent());
  }, [open]);

  const { date, rest } = useMemo(() => splitDate(query), [query]);
  const ds = date && !isNaN(date.getTime()) ? toDateString(date) : null;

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
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Not remembered this time
    }
  };

  // Things to do, found by name or a keyword
  const goTo = (to: string) => () => {
    navigate(to);
    setOpen(false);
  };
  const actions: (Result & { keywords: string })[] = [
    ...(canManageStaff
      ? [
          { id: "a-add-shift", kind: "action" as const, label: "Add a shift", keywords: "additional extra one-off open shift create", icon: icon(Plus), run: () => openAddShift({}) },
          { id: "a-cover", kind: "action" as const, label: "Find cover for open shifts", keywords: "shifts to cover open unfilled", icon: icon(AlertCircle), run: goTo("/manager/shifts-to-cover") },
          { id: "a-requests", kind: "action" as const, label: "Approve requests", keywords: "approvals holidays pending decide", icon: icon(CheckCheck), run: goTo("/requests") },
        ]
      : []),
    ...(isManager
      ? [
          { id: "a-new-rota", kind: "action" as const, label: "New rota", keywords: "create rota schedule build", icon: icon(CalendarPlus), run: goTo("/manager/rota-builder?new=1") },
          { id: "a-add-employee", kind: "action" as const, label: "Add employee", keywords: "new staff person hire create user", icon: icon(UserPlus), run: goTo("/manager/employees?add=1") },
        ]
      : []),
    ...(role === "EMPLOYEE" || role === "MANAGER"
      ? [{ id: "a-holiday", kind: "action" as const, label: "Request holiday", keywords: "time off leave annual book days", icon: icon(Sun), run: goTo("/holidays?request=1") }]
      : []),
    { id: "a-read", kind: "action" as const, label: "Mark all notifications read", keywords: "clear notifications alerts", icon: icon(Bell), run: () => { markAllRead.mutate(); setOpen(false); } },
    { id: "a-feed", kind: "action" as const, label: "Add my shifts to my calendar", keywords: "calendar feed google apple outlook ics subscribe", icon: icon(CalendarDays), run: goTo("/settings#calendar") },
    { id: "a-alerts", kind: "action" as const, label: "Phone notification settings", keywords: "alerts push notifications mute", icon: icon(Bell), run: goTo("/settings#notifications") },
    { id: "a-profile", kind: "action" as const, label: "Edit my profile", keywords: "name phone number me", icon: icon(Pencil), run: goTo("/settings#profile") },
    { id: "a-password", kind: "action" as const, label: "Change my password", keywords: "password security", icon: icon(KeyRound), run: goTo("/settings#password") },
    theme === "dark"
      ? { id: "a-light", kind: "action" as const, label: "Switch to light mode", keywords: "theme appearance light day", icon: icon(Sun), run: () => { setTheme("light"); setOpen(false); } }
      : { id: "a-dark", kind: "action" as const, label: "Switch to dark mode", keywords: "theme appearance dark night", icon: icon(Moon), run: () => { setTheme("dark"); setOpen(false); } },
    { id: "a-logout", kind: "action" as const, label: "Sign out", keywords: "log out logout exit", icon: icon(LogOut), run: () => { setOpen(false); logout.mutate(); } },
  ].map((a) => ({ ...a, recall: { label: a.label, sub: "Action", action: a.id } }));

  const results = useMemo((): Result[] => {
    const q = query.trim();
    const go = (to: string) => () => {
      navigate(to);
      setOpen(false);
    };
    const out: Result[] = [];
    const access = { isManager, isAssistantManager, isSystemAdmin: role === "SYSTEM_ADMIN" };

    // Recent picks when nothing's typed
    if (!q) {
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

    // A day: who's on, or your own shift
    if (ds && date) {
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
          out.push({ id: `add-${ds}`, kind: "action", label: `Add a shift on ${dayLabel(date)}`, icon: icon(Plus), run: () => openAddShift({ date: ds }) });
        }
      }
    }

    // People, and with a day, their shifts that day
    const personQuery = rest || (ds ? "" : q);
    const found =
      canManageStaff && personQuery
        ? (people ?? []).filter((p) => matchesWords(`${p.firstName} ${p.lastName} ${p.email}`, personQuery.replace(/^(edit|reset|add shift for|shift for)\s+/i, ""))).slice(0, 6)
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
          icon: <Avatar firstName={p.firstName} lastName={p.lastName} size="xs" />,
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
          icon: <Avatar firstName={p.firstName} lastName={p.lastName} size="xs" />,
          run: () => openPerson(p.id),
          recall: { label: `${p.firstName} ${p.lastName}`, sub: "Person", personId: p.id },
        });
      }
      // One clear match: what you can do for them
      if (found.length === 1) {
        const p = found[0];
        const canEdit = canEditStoreId(p.locationId);
        out.push({ id: `p-add-${p.id}`, kind: "action", label: `Add a shift for ${p.firstName}`, icon: icon(Plus), run: () => openAddShift({ userId: p.id }) });
        if (canEdit) {
          out.push({ id: `p-edit-${p.id}`, kind: "action", label: `Edit ${p.firstName} ${p.lastName}`, icon: icon(Pencil), run: go(`/manager/employees?person=${p.id}`) });
          out.push({ id: `p-reset-${p.id}`, kind: "action", label: `Reset ${p.firstName}'s password`, icon: icon(KeyRound), run: go(`/manager/employees?reset=${p.id}`) });
        }
      }
    }

    // Actions by name
    if (q) for (const a of actions) if (matchesWords(`${a.label} ${a.keywords}`, q)) out.push(a);

    // Shift templates by name or times: start a shift from one, or edit it
    if (canManageStaff && q && !ds) {
      const matched = (templates ?? [])
        .filter((t) => (!t.locationId || allowsId(t.locationId)) && matchesWords(`${t.name} ${t.startTime} ${t.endTime} template`, q))
        .slice(0, 4);
      for (const t of matched) {
        out.push({
          id: `tpl-${t.id}`,
          kind: "template",
          label: t.name,
          sub: `${t.startTime}–${t.endTime} · ${formatDuration(shiftHours(t.startTime, t.endTime))} · ${t.location?.name ?? "All stores"} · starts a new shift`,
          icon: icon(LayoutTemplate, "text-iris"),
          run: () => openAddShift({ startTime: t.startTime, endTime: t.endTime, location: t.location?.name, notes: t.notes ?? undefined }),
          recall: undefined,
        });
      }
      if (matched.length === 1 && isManager) {
        const t = matched[0];
        out.push({ id: `tpl-edit-${t.id}`, kind: "template", label: `Edit the ${t.name} template`, icon: icon(Pencil), run: go(`/manager/shift-templates?edit=${t.id}`) });
      }
    }

    // Rotas by name, store, status or a day they cover
    if (isManager && q) {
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
        const open = () => {
          if (elsewhere) {
            setOpen(false);
            toast(tabLocked ? notHereNote : `${r.location?.name ?? "That store"} is open in another tab`, "info");
            return;
          }
          if (r.locationId) setLocalStore(draft ? "rota" : "calendar", r.locationId);
          go(to)();
        };
        out.push({
          id: `rota-${r.id}`,
          kind: "rota",
          label,
          sub: `${r.location?.name ?? "All stores"} · ${elsewhere ? notHereNote : r.status === "DRAFT" ? "Draft, opens in the rota builder" : "Published, opens in the calendar"}`,
          icon: icon(CalendarRange),
          run: open,
          recall: { label, sub: "Rota", to },
        });
      }
    }

    // Stores: their calendar, team and hours
    if (canManageStaff && q && !ds && (stores?.length ?? 0) > 1) {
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
      if (!tabLocked && matchesWords("all stores everywhere", q)) {
        out.push({ id: "store-all", kind: "store", label: "Show all stores", sub: "On every screen in this tab", icon: icon(Layers), run: switchGlobal(null) });
      }
      for (const st of (stores ?? []).filter((s) => matchesWords(s.name, q)).slice(0, 2)) {
        if (!tabLocked && !lockedElsewhere.has(st.id)) {
          out.push({
            id: `store-switch-${st.id}`,
            kind: "store",
            label: `Switch to ${st.name}`,
            sub: sharedStore === st.id ? "Showing now" : "Every screen in this tab",
            icon: icon(MapPin, "text-iris"),
            run: switchGlobal(st.id),
          });
          out.push({ id: `store-tab-${st.id}`, kind: "store", label: `Open ${st.name} in a new tab`, sub: "Locked to it, beside this one", icon: icon(ExternalLink), run: () => { setOpen(false); popOut(st.id); } });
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
          out.push({
            id: `store-elsewhere-${st.id}`,
            kind: "store",
            label: `${st.name} is open in another tab`,
            sub: "Its calendar, team and hours are there",
            icon: icon(ExternalLink),
            run: () => setOpen(false),
          });
          continue;
        }
        out.push({ id: `store-cal-${st.id}`, kind: "store", label: `${st.name} calendar`, icon: icon(CalendarDays), run: showOn("calendar", st.id, "/calendar") });
        out.push({ id: `store-team-${st.id}`, kind: "store", label: `${st.name} team`, icon: icon(Users), run: showOn("employees", st.id, "/manager/employees") });
        if (isManager || isAssistantManager) {
          out.push({ id: `store-hours-${st.id}`, kind: "store", label: `${st.name} hours`, icon: icon(BarChart3), run: showOn("reports", st.id, "/manager/reports") });
        }
      }
    }

    // Screens
    const pages = allNavItems(access).filter((i) => !q || matchesWords(i.label, q) || (!ds && i.label.toLowerCase().includes(q.toLowerCase())));
    for (const i of pages.slice(0, q ? 6 : 10)) {
      const Icon = i.icon;
      out.push({ id: `page-${i.to}`, kind: "page", label: i.label, icon: <Icon className="h-4 w-4 text-fg-3" />, run: go(i.to), recall: { label: i.label, sub: "Screen", to: i.to } });
    }
    return SECTIONS.flatMap((sec) => out.filter((r) => r.kind === sec.kind));
    // `actions` is rebuilt with the same inputs below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, ds, rest, people, rotas, stores, templates, sharedStore, tabLocked, lockedElsewhere, allowsId, notHereNote, dayShifts, dayHolidays, recent, isManager, isAssistantManager, canManageStaff, role, theme]);

  useEffect(() => {
    if (active >= results.length) setActive(Math.max(0, results.length - 1));
  }, [results.length, active]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;
  const run = (r: Result) => {
    if (r.recall) remember(r.recall);
    r.run();
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-ink/40 px-3 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="w-full max-w-[600px] overflow-hidden rounded-card border border-line bg-white shadow-pop animate-pop-in">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-[18px] w-[18px] flex-shrink-0 text-fg-3" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (results[active]) run(results[active]);
              }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={results[active] ? `search-${results[active].id}` : undefined}
            placeholder={canManageStaff ? "Search people, days, rotas, templates or actions" : "Search screens, days or actions"}
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-3"
          />
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium text-fg-3 sm:block">Esc</kbd>
        </div>
        <div ref={list} id="search-results" role="listbox" className="max-h-[min(460px,60dvh)] overflow-y-auto p-1.5">
          {results.length === 0 && <p className="px-3 py-8 text-center text-[13px] text-fg-3">Nothing matches “{query}”</p>}
          {SECTIONS.map((sec) => {
            const items = results.filter((r) => r.kind === sec.kind);
            if (!items.length) return null;
            return (
              <div key={sec.kind} role="group" aria-label={sec.label}>
                <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">{sec.label}</div>
                {items.map((r) => {
                  const i = results.indexOf(r);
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
                        {r.sub && <span className="tnum block truncate text-[12px] text-fg-3">{r.sub}</span>}
                      </span>
                      {i === active && <CornerDownLeft className="h-3.5 w-3.5 flex-shrink-0 text-fg-3" />}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line-soft px-4 py-2.5 text-[12px] text-fg-3">
          <span>Try</span>
          {(canManageStaff ? ["tom friday", "14 dec", "early", "new rota", "reset megan"] : ["tomorrow", "next mon", "request holiday", "dark mode"]).map((t) => (
            <button key={t} type="button" onClick={() => setQuery(t)} className="rounded-md bg-canvas px-1.5 font-medium text-fg-2 hover:text-fg">
              {t}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
