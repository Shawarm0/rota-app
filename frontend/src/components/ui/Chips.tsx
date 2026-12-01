import { Check } from "lucide-react";
import clsx from "clsx";

interface ChipsProps {
  options: { value: string; label: string; disabled?: boolean }[];
  value: string[];
  onChange: (value: string[]) => void;
  label: string;
  className?: string;
}

// Pick any number from a short list, e.g. the other stores someone works at
export function Chips({ options, value, onChange, label, className }: ChipsProps) {
  return (
    <div role="group" aria-label={label} className={clsx("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={o.disabled}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={clsx(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors disabled:opacity-50",
              on ? "border-iris bg-iris-soft text-iris-ink" : "border-line-strong bg-white text-fg-2 hover:bg-canvas hover:text-fg",
            )}
          >
            {on && <Check className="h-3.5 w-3.5" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
