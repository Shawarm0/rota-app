import { useRef, useState } from "react";
import { Check, ChevronDown, ChevronsUpDown, ExternalLink, Layers, MapPin } from "lucide-react";
import clsx from "clsx";
import { Popover } from "../ui/Popover";
import { useStoreView } from "../../hooks/useStoreView";
import { BrandMark } from "./BrandMark";

// Picks the store every screen shows. "pill" sits in a screen's header; "sidebar" is the switcher under the logo.
export function StorePicker({ variant = "pill", className }: { variant?: "pill" | "sidebar"; className?: string }) {
  const { store, stores, multi, setStore, storeId, openInNewTab } = useStoreView();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  if (!multi) return null;

  const label = store?.name ?? "All stores";
  const pick = (id: string | null) => {
    setStore(id);
    setOpen(false);
  };
  const option = (id: string | null, name: string, sub?: string) => {
    const selected = storeId === id;
    return (
      <div key={id ?? "all"} className={clsx("group flex items-center rounded-lg transition-colors", selected ? "bg-iris-soft" : "hover:bg-line-soft")}>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={selected}
        onClick={() => pick(id)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left"
      >
        <span
          className={clsx(
            "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[9px]",
            selected ? "bg-iris text-white" : "bg-canvas text-fg-2",
          )}
        >
          {id ? <MapPin className="h-4 w-4" /> : <Layers className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={clsx("block truncate text-sm font-medium", selected ? "text-iris-ink" : "text-fg")}>{name}</span>
          {sub && <span className="block truncate text-[12px] text-fg-3">{sub}</span>}
        </span>
        {selected && <Check className="h-4 w-4 flex-shrink-0 text-iris" />}
      </button>
      {/* Work on another store beside this one */}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setOpen(false);
          openInNewTab(id);
        }}
        aria-label={`Open ${name} in a new tab`}
        title={`Open ${name} in a new tab`}
        className="mr-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-white hover:text-fg focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
      >
        <ExternalLink className="h-4 w-4" />
      </button>
      </div>
    );
  };

  return (
    <>
      {variant === "sidebar" ? (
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
          title="Change the store every screen shows"
        >
          <BrandMark className="h-[30px] w-[30px]" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white">Rota</span>
            <span className="block truncate text-xs text-sidebar-fg">{label}</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 flex-shrink-0 text-sidebar-fg" />
        </button>
      ) : (
        <button
          ref={anchor}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Store: ${label}. Change store`}
          onClick={() => setOpen((o) => !o)}
          className={clsx(
            "inline-flex h-[38px] max-w-full items-center gap-2 rounded-full border bg-white pl-2 pr-3 text-sm font-medium shadow-button transition-colors",
            open ? "border-iris ring-[3px] ring-iris-tint" : "border-line-strong hover:bg-canvas",
            className,
          )}
        >
          <span className={clsx("flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full", store ? "bg-iris-soft text-iris" : "bg-canvas text-fg-2")}>
            {store ? <MapPin className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
          </span>
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
          <ChevronDown className="h-4 w-4 flex-shrink-0 text-fg-3" />
        </button>
      )}
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} align={variant === "pill" ? "end" : "start"} role="menu" label="Store" className="w-[300px] p-1.5">
        {option(null, "All stores", `${stores.length} stores together`)}
        <div className="my-1 h-px bg-line-soft" />
        {stores.map((s) => option(s.id, s.name, s._count?.users ? `${s._count.users} people` : undefined))}
        <p className="px-2.5 pb-1 pt-2 text-[12px] leading-snug text-fg-3">
          Every screen in this tab shows the store you pick. To work on two stores at once, open one in a new tab with{" "}
          <ExternalLink className="inline h-3 w-3 align-[-1px]" />.
        </p>
      </Popover>
    </>
  );
}
