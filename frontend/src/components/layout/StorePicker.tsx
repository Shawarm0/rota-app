import { useRef, useState } from "react";
import { Check, ChevronDown, ChevronsUpDown, ExternalLink, Layers, Lock, MapPin, RotateCcw } from "lucide-react";
import clsx from "clsx";
import { Popover } from "../ui/Popover";
import { useStoreView } from "../../hooks/useStoreView";
import { BrandMark } from "./BrandMark";
import { term } from "../../lib/terms";

interface StorePickerProps {
  variant?: "pill" | "sidebar";
  // The screen this button belongs to; its choice only changes that screen
  screen?: string;
  className?: string;
}

// "sidebar": the store every screen in this tab starts from, with "open in a new tab".
// "pill": a screen's own store, which doesn't change the sidebar's.
export function StorePicker({ variant = "pill", screen, className }: StorePickerProps) {
  const isSidebar = variant === "sidebar";
  const view = useStoreView(isSidebar ? undefined : screen);
  const { store, stores, multi, setStore, storeId, locked, lockedElsewhere, popOut, globalStore, globalId, isLocal, allLabel } = view;
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  if (!multi) return null;

  const label = store?.name ?? allLabel;

  // A tab opened for one store works only on that store, so a screen's button just says which
  if (!isSidebar && locked) {
    return (
      <div
        role="note"
        aria-label={`${term.Store} on this screen: ${label}. This tab works only on ${label}`}
        title={`This tab works only on ${label}. Close it to work on other ${term.stores} here.`}
        className={clsx(
          "inline-flex h-[38px] max-w-full items-center gap-2 rounded-full border border-line-strong bg-canvas pl-2 pr-3 text-sm font-medium text-fg-2",
          className,
        )}
      >
        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-iris-soft text-iris">
          <Lock className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      </div>
    );
  }
  const pick = (id: string | null) => {
    setStore(id);
    setOpen(false);
  };

  const option = (id: string | null, name: string, sub?: string) => {
    const selected = storeId === id;
    // Stores open in another tab can't be picked here, on the sidebar or a screen
    const elsewhere = !!id && lockedElsewhere.has(id);
    return (
      <div key={id ?? "all"} className={clsx("group flex items-center rounded-lg transition-colors", selected ? "bg-iris-soft" : !elsewhere && "hover:bg-line-soft")}>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={selected}
          disabled={elsewhere}
          onClick={() => pick(id)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left disabled:cursor-not-allowed"
        >
          <span
            className={clsx(
              "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[9px]",
              selected ? "bg-iris text-white" : elsewhere ? "bg-canvas text-fg-3" : "bg-canvas text-fg-2",
            )}
          >
            {elsewhere ? <ExternalLink className="h-4 w-4" /> : id ? <MapPin className="h-4 w-4" /> : <Layers className="h-4 w-4" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className={clsx("block truncate text-sm font-medium", selected ? "text-iris-ink" : elsewhere ? "text-fg-3" : "text-fg")}>{name}</span>
            {(elsewhere || sub) && <span className="block truncate text-[12px] text-fg-3">{elsewhere ? "Open in another tab" : sub}</span>}
          </span>
          {selected && <Check className="h-4 w-4 flex-shrink-0 text-iris" />}
        </button>
        {/* Sidebar only: give this store its own tab */}
        {isSidebar && id && !elsewhere && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              popOut(id);
            }}
            aria-label={`Open ${name} in a new tab`}
            title={`Open ${name} in a new tab`}
            className="mr-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-white hover:text-fg focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 [@media(hover:none)]:!opacity-100"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  };

  const menu = isSidebar && locked ? (
    // A tab opened for one store stays on it
    <div className="flex gap-3 p-2.5">
      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[9px] bg-iris text-white">
        <Lock className="h-4 w-4" />
      </span>
      <p className="text-[13px] leading-snug text-fg-2">
        This tab works only on <span className="font-semibold text-fg">{globalStore?.name}</span>, and your other tabs can't change it. Close this tab to put things back to
        normal.
      </p>
    </div>
  ) : (
    <>
      {option(
        null,
        allLabel === `All ${term.stores}` ? `All ${term.stores}` : `All ${term.stores} here: ${allLabel}`,
        lockedElsewhere.size ? `${term.Stores} open in other tabs are left out` : `${stores.length} ${term.stores} together`,
      )}
      <div className="my-1 h-px bg-line-soft" />
      {stores.map((s) => option(s.id, s.name, s._count?.users ? `${s._count.users} people` : undefined))}
      {isSidebar ? (
        <p className="px-2.5 pb-1 pt-2 text-[12px] leading-snug text-fg-3">
          Every screen in this tab starts on this {term.store}. <ExternalLink className="inline h-3 w-3 align-[-1px]" /> opens {term.aStore} in its own tab, locked to it.
        </p>
      ) : (
        <>
          {isLocal && (
            <button
              type="button"
              onClick={() => pick(globalId)}
              className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-iris hover:bg-iris-soft"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Back to {globalStore?.name ?? allLabel} (sidebar)
            </button>
          )}
          <p className="px-2.5 pb-1 pt-2 text-[12px] leading-snug text-fg-3">Only changes this screen. The {term.store} in the sidebar sets every screen.</p>
        </>
      )}
    </>
  );

  return (
    <>
      {isSidebar ? (
        <button
          ref={anchor}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={clsx(
            "flex w-full min-w-0 items-center gap-2.5 rounded-[10px] px-1.5 py-1.5 text-left transition-colors hover:bg-ink-2",
            open && "bg-ink-2",
            className,
          )}
          title={locked ? `This tab is locked to ${label}` : `Change the ${term.store} every screen in this tab shows`}
        >
          <BrandMark className="h-[30px] w-[30px]" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white">Rota</span>
            <span className="flex items-center gap-1 truncate text-xs text-sidebar-fg">
              {locked && <Lock className="h-3 w-3 flex-shrink-0" aria-label="Locked" />}
              <span className="truncate">{label}</span>
            </span>
          </span>
          {locked ? <Lock className="h-4 w-4 flex-shrink-0 text-sidebar-fg" /> : <ChevronsUpDown className="h-4 w-4 flex-shrink-0 text-sidebar-fg" />}
        </button>
      ) : (
        <button
          ref={anchor}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`${term.Store} on this screen: ${label}. Change ${term.store}`}
          onClick={() => setOpen((o) => !o)}
          className={clsx(
            "relative inline-flex h-[38px] max-w-full items-center gap-2 rounded-full border bg-white pl-2 pr-3 text-sm font-medium shadow-button transition-colors",
            open ? "border-iris ring-[3px] ring-iris-tint" : isLocal ? "border-iris/60 hover:bg-canvas" : "border-line-strong hover:bg-canvas",
            className,
          )}
          title={isLocal ? `Only this screen (the sidebar shows another ${term.store})` : undefined}
        >
          <span className={clsx("flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full", store ? "bg-iris-soft text-iris" : "bg-canvas text-fg-2")}>
            {store ? <MapPin className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
          </span>
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
          <ChevronDown className="h-4 w-4 flex-shrink-0 text-fg-3" />
        </button>
      )}
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchor}
        align={isSidebar ? "start" : "end"}
        role="menu"
        label={isSidebar ? `${term.Store} for every screen` : `${term.Store} on this screen`}
        className="w-[300px] p-1.5"
      >
        {menu}
      </Popover>
    </>
  );
}
