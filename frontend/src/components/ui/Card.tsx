import type { HTMLAttributes, ReactNode } from "react";
import clsx from "clsx";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: boolean;
}

export function Card({ className, padding = true, children, ...props }: CardProps) {
  return (
    <div
      className={clsx("bg-white rounded-card border border-line shadow-card", padding && "p-4 sm:p-5", className)}
      {...props}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
  // Adds a divider under the header, for cards whose body is a list or table
  divided?: boolean;
}

// Title row for a card: section title, optional one-line description and right-aligned actions
export function CardHeader({ title, subtitle, actions, className, divided }: CardHeaderProps) {
  return (
    <div
      className={clsx(
        "flex items-center justify-between gap-3 flex-wrap px-4 sm:px-5 pt-4 pb-3",
        divided && "border-b border-line",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-[15px] leading-[22px] font-semibold text-fg">{title}</h2>
        {subtitle && <p className="text-[13px] text-fg-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}
