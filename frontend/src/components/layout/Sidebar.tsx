import { useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { Bell, Eye, EyeOff, GripVertical, LifeBuoy, LogOut, Search, SlidersHorizontal } from "lucide-react";
import { openSupport, useSupportConfig } from "../../lib/support";
import clsx from "clsx";
import { useAuthStore } from "../../stores/authStore";
import { useLogout } from "../../hooks/useAuth";
import { useFeatures } from "../../hooks/useFeatures";
import { usePermissions } from "../../hooks/usePermissions";
import { useNavCounts } from "../../hooks/useNavCounts";
import { applyNavLayout, sidebarGroups, sidebarFooter, roleLabel, type NavGroup, type NavItem } from "../../lib/navigation";
import { useNavLayout } from "../../hooks/useNavLayout";
import { Avatar } from "../ui/Avatar";
import { BrandMark } from "./BrandMark";
import { StorePicker } from "./StorePicker";
import { useStoreView } from "../../hooks/useStoreView";
import { NotificationsPopover } from "../notifications/NotificationsPopover";
import { useOverlays } from "../../lib/overlays";
import { term } from "../../lib/terms";

function NavBadge({ item, counts }: { item: NavItem; counts: ReturnType<typeof useNavCounts> }) {
  if (!item.badge) return null;
  const count = counts[item.badge];
  if (!count) return null;
  if (item.badge === "notifications") {
    return <span className="h-[7px] w-[7px] rounded-full bg-[#f97066]" aria-label={`${count} unread`} />;
  }
  const urgent = item.badge === "cover" || item.badge === "requests";
  return (
    <span
      className={clsx(
        "tnum rounded-full px-[7px] text-xs font-semibold leading-5",
        urgent ? "bg-warn-light/15 text-warn-light" : "bg-ink-3 text-line-strong",
      )}
    >
      {count}
    </span>
  );
}

function SidebarLink({ item, counts }: { item: NavItem; counts: ReturnType<typeof useNavCounts> }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        clsx(
          "flex h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors",
          isActive ? "bg-ink-2 text-white" : "text-sidebar-fg hover:bg-[#1a1d24] hover:text-white",
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={clsx("h-4 w-4", isActive && "text-iris-light")} strokeWidth={1.9} />
          <span className="flex-1 truncate">{item.label}</span>
          <NavBadge item={item} counts={counts} />
        </>
      )}
    </NavLink>
  );
}

type LaidOutGroup = Omit<NavGroup, "items"> & { items: (NavItem & { hidden: boolean })[] };

// Customising: drag pages (or Alt+↑/↓) to reorder them within their group, and the eye to hide them.
// Changes save as they're made.
function EditGroups({ groups, onChange }: { groups: LaidOutGroup[]; onChange: (groups: LaidOutGroup[]) => void }) {
  const [dragging, setDragging] = useState<{ group: number; to: string } | null>(null);
  // While dragging, the order as it would land
  const [preview, setPreview] = useState<LaidOutGroup[] | null>(null);
  const shown = preview ?? groups;

  const move = (list: LaidOutGroup[], g: number, from: number, to: number) => {
    if (to < 0 || to >= list[g].items.length || from === to) return list;
    const items = [...list[g].items];
    const [it] = items.splice(from, 1);
    items.splice(to, 0, it);
    return list.map((grp, i) => (i === g ? { ...grp, items } : grp));
  };
  const toggle = (g: number, to: string) =>
    onChange(groups.map((grp, i) => (i === g ? { ...grp, items: grp.items.map((it) => (it.to === to ? { ...it, hidden: !it.hidden } : it)) } : grp)));

  return (
    <>
      {shown.map((group, g) => (
        <div key={group.label ?? g} className="space-y-0.5">
          {group.label && <div className="px-2.5 pb-1 pt-4 text-xs text-sidebar-label">{group.label}</div>}
          <ul className="space-y-0.5">
            {group.items.map((item, i) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.to + item.label}
                  draggable
                  tabIndex={0}
                  aria-label={`${item.label}${item.hidden ? ", hidden" : ""}. Alt+Up or Alt+Down to move.`}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", item.to);
                    setDragging({ group: g, to: item.to });
                  }}
                  onDragOver={(e) => {
                    if (!dragging || dragging.group !== g) return;
                    e.preventDefault();
                    const from = shown[g].items.findIndex((it) => it.to === dragging.to);
                    if (from !== i) setPreview(move(shown, g, from, i));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (preview) onChange(preview);
                    setPreview(null);
                    setDragging(null);
                  }}
                  onDragEnd={() => {
                    setPreview(null);
                    setDragging(null);
                  }}
                  onKeyDown={(e) => {
                    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                    e.preventDefault();
                    const target = e.currentTarget;
                    onChange(move(groups, g, i, e.key === "ArrowUp" ? i - 1 : i + 1));
                    // Keep focus on the page that moved
                    requestAnimationFrame(() => (target.parentElement?.querySelector(`[data-to="${item.to}"]`) as HTMLElement | null)?.focus());
                  }}
                  data-to={item.to}
                  className={clsx(
                    "group flex h-[34px] cursor-grab items-center gap-2 rounded-lg border border-dashed px-1.5 text-sm font-medium outline-none transition-colors focus-visible:border-iris-light active:cursor-grabbing",
                    dragging?.to === item.to ? "border-iris-light bg-ink-2 text-white" : "border-ink-3 hover:bg-[#1a1d24]",
                    item.hidden ? "text-sidebar-label" : "text-sidebar-fg",
                  )}
                >
                  <GripVertical className="h-3.5 w-3.5 flex-shrink-0 text-sidebar-label" aria-hidden="true" />
                  <Icon className={clsx("h-4 w-4 flex-shrink-0", item.hidden && "opacity-50")} strokeWidth={1.9} />
                  <span className={clsx("flex-1 truncate", item.hidden && "line-through decoration-sidebar-label/60")}>{item.label}</span>
                  <button
                    type="button"
                    onClick={() => toggle(g, item.to)}
                    aria-label={item.hidden ? `Show ${item.label}` : `Hide ${item.label}`}
                    title={item.hidden ? "Show" : "Hide"}
                    className="rounded-md p-1 text-sidebar-label transition-colors hover:bg-ink-3 hover:text-white"
                  >
                    {item.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

// Desktop navigation: a dark column with the brand, grouped links, and the signed-in person at the bottom
export function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const { isManager, isAssistantManager, homeStore } = usePermissions();
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const logoutMutation = useLogout();
  const counts = useNavCounts();
  const { multi: multiStore } = useStoreView();
  const { layout, save } = useNavLayout();
  const { has } = useFeatures();
  const groups = applyNavLayout(sidebarGroups({ isOwner: user?.role === "OWNER", isManager, isAssistantManager, isSystemAdmin, has }), layout);
  const [customising, setCustomising] = useState(false);
  const saveGroups = (next: LaidOutGroup[]) =>
    save({ order: next.flatMap((g) => g.items.map((i) => i.to)), hidden: next.flatMap((g) => g.items.filter((i) => i.hidden).map((i) => i.to)) });
  const hiddenCount = groups.reduce((n, g) => n + g.items.filter((i) => i.hidden).length, 0);
  const footer = sidebarFooter.filter((i) => i.to !== "/notifications");
  const { data: support } = useSupportConfig();
  const setSearchOpen = useOverlays((s) => s.setSearchOpen);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <aside className="sticky top-0 flex h-screen w-60 flex-shrink-0 flex-col bg-ink px-3 py-3.5 text-sidebar-fg ios:top-[env(safe-area-inset-top)] ios:h-[calc(100vh-env(safe-area-inset-top))]">
      {/* Managers with several stores switch the store every screen shows here */}
      {multiStore && !isSystemAdmin ? (
        <div className="pb-3">
          <StorePicker variant="sidebar" />
        </div>
      ) : (
        <div className="flex items-center gap-2.5 px-1.5 pb-4 pt-1">
          <BrandMark className="h-[30px] w-[30px]" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white">Rota</div>
            <div className="truncate text-xs">{homeStore?.name ?? (isSystemAdmin ? "Administration" : `All ${term.stores}`)}</div>
          </div>
        </div>
      )}

      {!isSystemAdmin && (
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="mb-1 flex h-[34px] items-center gap-2.5 rounded-lg border border-ink-3 bg-ink-2/60 px-2.5 text-sm text-sidebar-fg transition-colors hover:bg-ink-2 hover:text-white"
        >
          <Search className="h-4 w-4" strokeWidth={1.9} />
          <span className="flex-1 text-left">Search</span>
          <kbd className="rounded border border-ink-3 px-1 text-[11px] text-sidebar-label">{isMac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
      )}

      <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto">
        {customising ? (
          <>
            <div className="mt-2 rounded-lg bg-ink-2 px-2.5 py-2 text-xs">
              <p className="font-semibold text-white">Customise your sidebar</p>
              <p className="mt-0.5 leading-[1.45]">Drag pages to reorder them, and use the eye to hide ones you don't use. Hidden pages are still in search.</p>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setCustomising(false)}
                  className="h-7 rounded-md bg-iris px-2.5 text-xs font-semibold text-white transition-colors hover:bg-iris-hover"
                >
                  Done
                </button>
                <button
                  type="button"
                  onClick={() => save(null)}
                  disabled={!layout}
                  className="h-7 rounded-md px-2.5 text-xs font-medium text-sidebar-fg transition-colors hover:bg-ink-3 hover:text-white disabled:opacity-40"
                >
                  Reset
                </button>
              </div>
            </div>
            <EditGroups groups={groups} onChange={saveGroups} />
          </>
        ) : (
          <>
            {groups.map((group, i) => {
              const visible = group.items.filter((it) => !it.hidden);
              if (!visible.length) return null;
              return (
                <div key={group.label ?? i} className="space-y-0.5">
                  {group.label && <div className="px-2.5 pb-1 pt-4 text-xs text-sidebar-label">{group.label}</div>}
                  {visible.map((item) => (
                    <SidebarLink key={item.to + item.label} item={item} counts={counts} />
                  ))}
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setCustomising(true)}
              className="mt-3 flex h-[30px] w-full items-center gap-2.5 rounded-lg px-2.5 text-xs text-sidebar-label transition-colors hover:bg-[#1a1d24] hover:text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span className="flex-1 text-left">Customise{hiddenCount ? ` · ${hiddenCount} hidden` : ""}</span>
            </button>
          </>
        )}
      </nav>

      <div className="space-y-0.5 pt-4">
        {!isSystemAdmin && (
          <>
            <button
              ref={bellRef}
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-expanded={bellOpen}
              aria-haspopup="dialog"
              className={clsx(
                "flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors",
                bellOpen ? "bg-ink-2 text-white" : "text-sidebar-fg hover:bg-[#1a1d24] hover:text-white",
              )}
            >
              <Bell className={clsx("h-4 w-4", bellOpen && "text-iris-light")} strokeWidth={1.9} />
              <span className="flex-1 text-left">Notifications</span>
              {counts.notifications > 0 && (
                <span className="tnum rounded-full bg-[#f97066]/15 px-[7px] text-xs font-semibold leading-5 text-[#f97066]">{counts.notifications}</span>
              )}
            </button>
            <NotificationsPopover open={bellOpen} onClose={() => setBellOpen(false)} anchorRef={bellRef} />
          </>
        )}
        {footer.map((item) => (
          <SidebarLink key={item.to} item={item} counts={counts} />
        ))}
        {support?.enabled && (
          <button
            type="button"
            onClick={openSupport}
            className="flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-sidebar-fg transition-colors hover:bg-[#1a1d24] hover:text-white"
          >
            <LifeBuoy className="h-4 w-4" strokeWidth={1.9} />
            <span className="flex-1 text-left">Report a problem</span>
          </button>
        )}
        {user && (
          <div className="mt-2.5 flex items-center gap-2.5 border-t border-ink-2 px-1.5 pt-3">
            <Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} className="!bg-[#2b2f3a] !text-white" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-xs">{roleLabel(user.role, isAssistantManager)}</p>
            </div>
            <button
              onClick={() => logoutMutation.mutate()}
              aria-label="Log out"
              title="Log out"
              className="rounded-lg p-1.5 text-sidebar-fg transition-colors hover:bg-ink-2 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
