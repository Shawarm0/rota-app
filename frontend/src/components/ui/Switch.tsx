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
  // lg: the phone's list size, as in iPhone settings
  size?: "md" | "lg";
}

// An on/off setting with its label, e.g. "Ask staff to cover it"
export function Switch({ checked, onChange, label, description, disabled, className, size = "md" }: SwitchProps) {
  const lg = size === "lg";
  const id = useId();
  return (
    <div className={clsx("flex justify-between gap-4", lg ? "items-center" : "items-start", disabled && "opacity-60", className)}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className={clsx("block text-fg", lg ? "text-[16px] leading-[21px]" : "text-sm font-medium")}>{label}</span>
        {description && <span className={clsx("mt-0.5 block text-[13px] text-fg-3", lg && "leading-[18px]")}>{description}</span>}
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
          "relative inline-flex flex-shrink-0 items-center rounded-full transition-colors",
          lg ? "h-[31px] w-[51px]" : "mt-0.5 h-6 w-10",
          checked ? "bg-iris" : "bg-line-strong",
        )}
      >
        <span
          className={clsx(
            "inline-block rounded-full bg-white shadow-[0_1px_2px_rgb(15_17_21/0.25)] transition-transform",
            lg ? "h-[27px] w-[27px]" : "h-5 w-5",
            checked ? (lg ? "translate-x-[22px]" : "translate-x-[18px]") : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}
