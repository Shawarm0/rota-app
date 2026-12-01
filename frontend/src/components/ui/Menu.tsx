import { useRef, useState } from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { buttonClass } from "./styles";
import clsx from "clsx";
import { Popover } from "./Popover";

export interface MenuItem {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
  danger?: boolean;
  hidden?: boolean;
  disabled?: boolean;
}

// A "…" button with a short list of actions, so rows don't carry a strip of icon buttons
// Pass a buttonLabel for a labelled button (e.g. "Export") instead of the "…" icon
export function Menu({ items, label, buttonLabel, disabled }: { items: MenuItem[]; label: string; buttonLabel?: React.ReactNode; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const shown = items.filter((i) => !i.hidden);
  if (!shown.length) return null;
  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-label={buttonLabel ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={
          buttonLabel
            ? buttonClass("secondary")
            : clsx("flex h-8 w-8 items-center justify-center rounded-lg text-fg-2 transition-colors hover:bg-line-soft hover:text-fg", open && "bg-line-soft text-fg")
        }
      >
        {buttonLabel ? (
          <>
            {buttonLabel} <ChevronDown className="h-4 w-4 text-fg-3" />
          </>
        ) : (
          <MoreHorizontal className="h-4 w-4" />
        )}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} align="end" role="menu" label={label} className="min-w-[200px] p-1">
        {shown.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={clsx(
                "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors disabled:opacity-50",
                item.danger ? "text-bad hover:bg-bad-soft" : "text-fg hover:bg-line-soft",
              )}
            >
              {Icon && <Icon className={clsx("h-4 w-4", item.danger ? "text-bad" : "text-fg-3")} />}
              {item.label}
            </button>
          );
        })}
      </Popover>
    </>
  );
}
