import clsx from "clsx";
import type { ShiftStatus } from "../../types";
import { SHIFT_STATUS_COLORS, SHIFT_STATUS_LABELS } from "../../lib/constants";

interface BadgeProps {
  status: ShiftStatus;
  className?: string;
}

export function ShiftBadge({ status, className }: BadgeProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        SHIFT_STATUS_COLORS[status],
        className,
      )}
    >
      {SHIFT_STATUS_LABELS[status]}
    </span>
  );
}

interface GenericBadgeProps {
  children: React.ReactNode;
  variant?: "blue" | "green" | "red" | "yellow" | "gray" | "purple";
  className?: string;
}

const badgeVariants = {
  blue: "bg-iris-soft text-iris-ink",
  green: "bg-ok-soft text-ok-ink",
  red: "bg-bad-soft text-bad",
  yellow: "bg-warn-soft text-warn-ink",
  gray: "bg-line-soft text-fg-2",
  purple: "bg-[#f3edfd] text-[#6a3bb5]",
};

export function Badge({ children, variant = "gray", className }: GenericBadgeProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        badgeVariants[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
