import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Building2, MapPin, Search, Trash2 } from "lucide-react";
import clsx from "clsx";
import { Avatar } from "../ui/Avatar";
import { useOverlayLayer } from "../ui/Modal";
import { useAdminSearch } from "../../hooks/useAdminTools";
import { roleText } from "../../lib/adminFormat";
import { allNavItems } from "../../lib/navigation";
import { useOverlays } from "../../lib/overlays";
import { useBackToClose } from "../../phone/sheet";

interface Hit {
  key: string;
  group: string;
  icon: ReactNode;
  title: string;
  detail?: string;
  to: string;
}

const square = "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[9px] bg-iris-soft text-iris-ink [&_svg]:h-4 [&_svg]:w-4";

// The system admin's search: every person, business and store, and the admin's own pages. ⌘K or Ctrl+K.
export function AdminSearch() {
  const open = useOverlays((s) => s.searchOpen);
  const setOpen = useOverlays((s) => s.setSearchOpen);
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
  return open ? <SearchBox onClose={() => setOpen(false)} /> : null;
}

function SearchBox({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const isTop = useOverlayLayer(true);
  useBackToClose(true, onClose);
  // Wait for a pause in typing
  useEffect(() => {
    const t = window.setTimeout(() => setQ(text.trim()), 150);
    return () => window.clearTimeout(t);
  }, [text]);
  const { data, isFetching, isError } = useAdminSearch(q);

  const words = text.trim().toLowerCase();
  const pages: Hit[] = allNavItems({ isOwner: false, isManager: false, isAssistantManager: false, isSystemAdmin: true, has: () => true })
    .filter((i) => i.label.toLowerCase().includes(words))
    .map((i) => ({ key: i.to, group: "Pages", icon: <span className={square}><i.icon /></span>, title: i.label, to: i.to }));
  const found: Hit[] =
    words.length > 1 && data
      ? [
          ...data.people.map((p) => ({
            key: p.id,
            group: "People",
            icon: <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} />,
            title: `${p.firstName} ${p.lastName}`,
            detail: [roleText(p), p.business?.name, p.location?.name, !p.active && "deactivated"].filter(Boolean).join(" · "),
            to: `/admin/people/${p.id}`,
          })),
          ...data.businesses.map((b) => ({ key: b.id, group: "Businesses", icon: <span className={square}><Building2 /></span>, title: b.name, detail: `${b._count.users} ${b._count.users === 1 ? "person" : "people"}${b.pausedAt ? " · paused" : ""}`, to: `/admin/businesses/${b.id}` })),
          ...data.stores.map((s) => ({ key: s.id, group: "Stores", icon: <span className={square}><MapPin /></span>, title: s.name, detail: s.business.name, to: `/admin/businesses/${s.business.id}` })),
          ...data.bin.map((p) => ({ key: `bin-${p.id}`, group: "In the bin", icon: <span className={square}><Trash2 /></span>, title: `${p.firstName} ${p.lastName}`, detail: p.business?.name, to: "/admin/bin" })),
        ]
      : [];
  const hits = [...found, ...pages];
  const current = Math.min(at, hits.length - 1);
  const go = (h: Hit) => {
    onClose();
    navigate(h.to, { state: { backLabel: "Search" } });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && isTop()) onClose();
    if (e.key === "Enter" && hits[current]) go(hits[current]);
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step || !hits.length) return;
    e.preventDefault();
    const next = (current + step + hits.length) % hits.length;
    setAt(next);
    list.current?.querySelector(`[data-i="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas md:block md:bg-ink/40 md:p-4 md:pt-[12vh] md:backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Search" onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col md:mx-auto md:max-h-[70vh] md:max-w-[560px] md:overflow-hidden md:rounded-2xl md:bg-white md:shadow-pop">
        <div className="flex items-center gap-2.5 border-b border-line px-4 pb-2.5 pt-[calc(env(safe-area-inset-top)+10px)] md:py-3">
          <Search className="h-[18px] w-[18px] flex-shrink-0 text-fg-3" />
          <input
            autoFocus
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls="admin-search-list"
            aria-activedescendant={hits[current] ? `hit-${current}` : undefined}
            aria-label="Search people, businesses and stores"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setAt(0);
            }}
            placeholder="Name, email, phone, business or store"
            className="h-9 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-fg-3"
          />
          <button type="button" onClick={onClose} className="text-[15px] font-medium text-iris md:text-[13px]">Close</button>
        </div>
        <div ref={list} id="admin-search-list" role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
          {hits.map((h, i) => (
            <div key={h.key}>
              {hits[i - 1]?.group !== h.group && <p className="px-2.5 pb-1 pt-2.5 text-xs font-medium text-fg-3">{h.group}</p>}
              <button
                id={`hit-${i}`}
                data-i={i}
                type="button"
                role="option"
                aria-selected={i === current}
                tabIndex={-1}
                onMouseMove={() => setAt(i)}
                onClick={() => go(h)}
                className={clsx("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", i === current && "bg-line-soft")}
              >
                {h.icon}
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium md:text-sm">{h.title}</span>
                  {h.detail && <span className="block truncate text-[13px] text-fg-3">{h.detail}</span>}
                </span>
              </button>
            </div>
          ))}
          {!hits.length && <p className="px-3 py-8 text-center text-sm text-fg-3">{isError ? "Couldn't search. Try again." : isFetching || q !== text.trim() ? "Searching…" : "Nothing found."}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
