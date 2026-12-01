import { type InputHTMLAttributes, forwardRef } from "react";
import clsx from "clsx";
import { fieldClass } from "./styles";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  // Classes for the wrapper, e.g. flex-1 to fill a row beside a button
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ className, label, error, id, wrapperClassName, ...props }, ref) => {
  return (
    <div className={clsx("space-y-1.5 min-w-0", wrapperClassName)}>
      {label && (
        <label htmlFor={id} className="block text-[13px] font-medium text-fg-2">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        className={clsx(fieldClass, error ? "border-red-300 focus:border-bad focus:ring-bad-soft" : "border-line-strong", className)}
        {...props}
      />
      {error && <p className="text-[13px] text-bad">{error}</p>}
    </div>
  );
});

Input.displayName = "Input";
