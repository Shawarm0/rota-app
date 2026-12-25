import { Check } from "lucide-react";
import clsx from "clsx";
import { ROLE_COLOURS } from "../../lib/roles";

const NAMES = ["Purple", "Amber", "Green", "Red", "Violet", "Teal", "Orange", "Pink"];

export function ColourSwatches({ value, onChange, large }: { value: string; onChange: (c: string) => void; large?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Role colour" className={clsx("flex flex-wrap items-center", large ? "justify-between gap-1" : "gap-2")}>
      {ROLE_COLOURS.map((c, i) => {
        const selected = value.toLowerCase() === c.toLowerCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={NAMES[i]}
            onClick={() => onChange(c)}
            className={clsx("flex cursor-pointer items-center justify-center rounded-full transition-transform", large ? "h-9 w-9" : "h-7 w-7", !selected && "hover:scale-110")}
            style={{ backgroundColor: c, boxShadow: selected ? `0 0 0 2px var(--color-white, #fff), 0 0 0 4px ${c}` : undefined }}
          >
            {selected && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}
