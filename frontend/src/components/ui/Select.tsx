import { type SelectHTMLAttributes, forwardRef } from "react";
import { ChevronsUpDown } from "lucide-react";
import clsx from "clsx";
import { fieldClass } from "./styles";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: Array<{ value: string; label: string }>;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, id, options, ...props }, ref) => {
    return (
      <div className="space-y-1.5 min-w-0">
        {label && (
          <label htmlFor={id} className="block text-[13px] font-medium text-fg-2">
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={id}
            aria-invalid={error ? true : undefined}
            className={clsx(
              fieldClass,
              "appearance-none pr-9 cursor-pointer",
              error ? "border-red-300" : "border-line-strong",
              className,
            )}
            {...props}
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
        </div>
        {error && <p className="text-[13px] text-bad">{error}</p>}
      </div>
    );
  },
);

Select.displayName = "Select";
