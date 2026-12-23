import { useId } from "react";
import clsx from "clsx";
import { haptic } from "../../lib/appBridge";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

// An on/off setting with its label, e.g. "Ask staff to cover it"
export function Switch({ checked, onChange, label, description, disabled, className }: SwitchProps) {
  const id = useId();
  return (
    <div className={clsx("flex items-start justify-between gap-4", disabled && "opacity-60", className)}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-medium text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-[13px] text-fg-3">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => {
          haptic("selection");
          onChange(!checked);
        }}
        className={clsx(
          "relative mt-0.5 inline-flex h-6 w-10 flex-shrink-0 items-center rounded-full transition-colors",
          checked ? "bg-iris" : "bg-line-strong",
        )}
      >
        <span
          className={clsx(
            "inline-block h-5 w-5 rounded-full bg-white shadow-[0_1px_2px_rgb(15_17_21/0.25)] transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}
