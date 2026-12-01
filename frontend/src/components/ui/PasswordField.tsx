import { forwardRef, useImperativeHandle, useRef, useState, type InputHTMLAttributes } from "react";
import { Check, Copy, Eye, EyeOff, Sparkles } from "lucide-react";
import clsx from "clsx";
import { fieldClass } from "./styles";
import { generatePassword } from "../../lib/password";

interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
  error?: string;
  hint?: string;
  // Offer "Generate" and "Copy", for setting someone else's password; called with the new password
  onGenerate?: (password: string) => void;
  wrapperClassName?: string;
}

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(
  ({ label, error, hint, onGenerate, id, className, wrapperClassName, ...props }, ref) => {
    const [visible, setVisible] = useState(false);
    const [copied, setCopied] = useState(false);
    const inner = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => inner.current as HTMLInputElement);

    const copy = async () => {
      const v = inner.current?.value;
      if (!v) return;
      try {
        await navigator.clipboard.writeText(v);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      } catch {
        // Clipboard blocked; showing the password lets them copy it by hand
        setVisible(true);
      }
    };

    const iconBtn = "flex h-7 w-7 items-center justify-center rounded-md text-fg-3 hover:bg-line-soft hover:text-fg";
    return (
      <div className={clsx("min-w-0 space-y-1.5", wrapperClassName)}>
        {(label || onGenerate) && (
          <div className="flex items-center justify-between gap-2">
            {label && (
              <label htmlFor={id} className="block text-[13px] font-medium text-fg-2">
                {label}
              </label>
            )}
            {onGenerate && (
              <button
                type="button"
                onClick={() => {
                  onGenerate(generatePassword());
                  setVisible(true);
                }}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-iris hover:text-iris-hover"
              >
                <Sparkles className="h-3.5 w-3.5" /> Generate
              </button>
            )}
          </div>
        )}
        <div className="relative">
          <input
            ref={inner}
            id={id}
            type={visible ? "text" : "password"}
            aria-invalid={error ? true : undefined}
            className={clsx(fieldClass, onGenerate ? "pr-[68px]" : "pr-10", error ? "border-red-300" : "border-line-strong", visible && "tnum", className)}
            {...props}
          />
          <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
            {onGenerate && (
              <button type="button" onClick={copy} className={iconBtn} aria-label={copied ? "Copied" : "Copy password"} title="Copy">
                {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              className={iconBtn}
              aria-label={visible ? "Hide password" : "Show password"}
              aria-pressed={visible}
              title={visible ? "Hide" : "Show"}
            >
              {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {hint && !error && <p className="text-[12px] text-fg-3">{hint}</p>}
        {error && <p className="text-[13px] text-bad">{error}</p>}
      </div>
    );
  },
);
PasswordField.displayName = "PasswordField";
