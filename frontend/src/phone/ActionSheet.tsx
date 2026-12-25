import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { useOverlayLayer } from "../components/ui/Modal";
import { useSheet } from "./sheet";
import type { MenuItem } from "../components/ui/Menu";

// A list of actions that rises from the bottom, with Cancel on its own beneath, as iPhone apps show
// for "…". Takes the same items as the desktop's Menu, so both offer exactly the same things.
export function ActionSheet({ open, onClose, title, items }: { open: boolean; onClose: () => void; title?: ReactNode; items: MenuItem[] }) {
  const isTop = useOverlayLayer(open);
  const overlay = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && isTop() && close.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const shown = items.filter((i) => !i.hidden);
  useSheet({ open: open && shown.length > 0, overlay, sheet, onClose });
  if (!open || !shown.length) return null;
  return createPortal(
    <div
      ref={overlay}
      className="fixed inset-0 z-50 flex flex-col justify-end px-2.5 pb-[calc(env(safe-area-inset-bottom)+10px)]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div data-backdrop className="pointer-events-none absolute inset-0 bg-ink/40 animate-backdrop-in" aria-hidden="true" />
      <div ref={sheet} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Options"} className="relative flex flex-col gap-2 animate-sheet-up">
        <div className="overflow-hidden rounded-[14px] bg-white/95 backdrop-blur-xl">
          {title && <p className="border-b border-line-soft px-4 py-3 text-center text-[13px] font-medium text-fg-3">{title}</p>}
          <div className="divide-y divide-line-soft">
            {shown.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => {
                    onClose();
                    item.onSelect();
                  }}
                  className={clsx(
                    "flex min-h-[56px] w-full items-center justify-center gap-2.5 px-4 text-[18px] transition-colors active:bg-line-soft disabled:opacity-50",
                    item.danger ? "text-bad" : "text-iris",
                  )}
                >
                  {Icon && <Icon className="h-5 w-5" />}
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
        <button type="button" onClick={onClose} className="min-h-[56px] rounded-[14px] bg-white text-[18px] font-semibold text-iris active:bg-line-soft">
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  );
}
