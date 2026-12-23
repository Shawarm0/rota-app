import clsx from "clsx";
import { haptic } from "../../lib/appBridge";

interface SegmentedProps<T extends string> {
  options: { value: T; label: React.ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
  size?: "sm" | "md";
}

// A row of mutually exclusive choices on a grey track, e.g. Week 1 / Week 2 or a shift's status
export function Segmented<T extends string>({ options, value, onChange, label, className, size = "md" }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={clsx("inline-flex rounded-[10px] bg-[#e9ebef] p-[3px]", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              if (o.value !== value) haptic("selection");
              onChange(o.value);
            }}
            className={clsx(
              "flex-1 whitespace-nowrap rounded-lg px-3.5 font-medium transition-colors",
              size === "sm" ? "h-7 text-[13px]" : "h-[30px] text-[13px]",
              active ? "bg-white text-fg font-semibold shadow-[0_1px_2px_rgb(15_17_21/0.1)]" : "text-fg-2 hover:text-fg",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
