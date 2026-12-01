import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CalendarDays, CornerDownLeft, Search } from "lucide-react";
import clsx from "clsx";
import { useOverlays } from "../../lib/overlays";
import { allNavItems } from "../../lib/navigation";
import { usePermissions } from "../../hooks/usePermissions";
import { useUsers } from "../../hooks/useUsers";
import { useAuthStore } from "../../stores/authStore";
import { Avatar } from "../ui/Avatar";
import { toDateString } from "../../lib/dateUtils";
import { parseDateQuery } from "../../lib/dateQuery";
import { STAFF_ROLES } from "../../types";

type Result = { id: string; kind: "page" | "person" | "date"; label: string; sub?: string; run: () => void; icon?: React.ReactNode };

// ⌘K: jump to any screen, person or date
export function CommandPalette() {
  const open = useOverlays((s) => s.searchOpen);
  const setOpen = useOverlays((s) => s.setSearchOpen);
  const openPerson = useOverlays((s) => s.openPerson);
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.user?.role);
  const { isManager, isAssistantManager, canManageStaff } = usePermissions();
  const { data: people } = useUsers(STAFF_ROLES, canManageStaff && open);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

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
    }
  }, [open]);

  const results = useMemo((): Result[] => {
    const q = query.trim().toLowerCase();
    const go = (to: string) => () => {
      navigate(to);
      setOpen(false);
    };
    const pages = allNavItems({ isManager, isAssistantManager, isSystemAdmin: role === "SYSTEM_ADMIN" })
      .filter((i) => !q || i.label.toLowerCase().includes(q))
      .map((i): Result => {
        const Icon = i.icon;
        return { id: `page-${i.to}`, kind: "page", label: i.label, run: go(i.to), icon: <Icon className="h-4 w-4 text-fg-3" /> };
      });
    const found = q
      ? (people ?? [])
          .filter((p) => `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
          .slice(0, 6)
          .map((p): Result => ({
            id: `person-${p.id}`,
            kind: "person",
            label: `${p.firstName} ${p.lastName}`,
            sub: p.location?.name,
            run: () => openPerson(p.id),
            icon: <Avatar firstName={p.firstName} lastName={p.lastName} size="xs" />,
          }))
      : [];
    const date = parseDateQuery(query);
    const dateResult: Result[] =
      date && !isNaN(date.getTime())
        ? [
            {
              id: "date",
              kind: "date",
              label: date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
              sub: "Open in the calendar",
              run: go(`/calendar?view=day&date=${toDateString(date)}`),
              icon: <CalendarDays className="h-4 w-4 text-iris" />,
            },
          ]
        : [];
    return [...dateResult, ...found, ...pages.slice(0, q ? 8 : 12)];
  }, [query, people, isManager, isAssistantManager, role, navigate, setOpen, openPerson]);

  if (!open) return null;
  const sections: { kind: Result["kind"]; label: string }[] = [
    { kind: "date", label: "Date" },
    { kind: "person", label: "People" },
    { kind: "page", label: "Go to" },
  ];
  let index = -1;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-ink/40 px-3 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="w-full max-w-[560px] overflow-hidden rounded-card border border-line bg-white shadow-pop animate-pop-in">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-[18px] w-[18px] flex-shrink-0 text-fg-3" />
          <input
            ref={input}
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
                results[active]?.run();
              }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={results[active] ? `search-${results[active].id}` : undefined}
            placeholder={canManageStaff ? "Search screens, people or a date like 14 Dec" : "Search screens or a date like 14 Dec"}
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-3"
          />
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium text-fg-3 sm:block">Esc</kbd>
        </div>
        <div id="search-results" role="listbox" className="max-h-[min(420px,60dvh)] overflow-y-auto p-1.5">
          {results.length === 0 && <p className="px-3 py-8 text-center text-[13px] text-fg-3">Nothing matches “{query}”</p>}
          {sections.map((sec) => {
            const items = results.filter((r) => r.kind === sec.kind);
            if (!items.length) return null;
            return (
              <div key={sec.kind}>
                <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">{sec.label}</div>
                {items.map((r) => {
                  index = results.indexOf(r);
                  const i = index;
                  return (
                    <div
                      key={r.id}
                      id={`search-${r.id}`}
                      role="option"
                      aria-selected={i === active}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => r.run()}
                      className={clsx("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5", i === active && "bg-line-soft")}
                    >
                      <span className="flex h-6 w-6 items-center justify-center">{r.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.label}</span>
                        {r.sub && <span className="block truncate text-[12px] text-fg-3">{r.sub}</span>}
                      </span>
                      {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-fg-3" />}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
