import type { ShiftStatus } from "../types";

// Badge colours for each shift status: assigned in iris, additional in green, available shown as unfilled
export const SHIFT_STATUS_COLORS: Record<ShiftStatus, string> = {
  ASSIGNED: "bg-iris-soft text-iris-ink",
  ADDITIONAL: "bg-ok-soft text-ok-ink",
  AVAILABLE: "bg-line-soft text-fg-2 border border-dashed border-line-strong",
};

// Shift blocks on rotas and calendars: fill, text and border for each status
export const SHIFT_CHIP_COLORS: Record<ShiftStatus, string> = {
  ASSIGNED: "bg-iris-soft text-iris-ink border-iris-soft",
  ADDITIONAL: "bg-ok-soft text-ok-ink border-ok-soft",
  AVAILABLE: "hatch-open text-fg-2 border-line",
};

// A shift at another store still waiting for the person's home store manager
export const PENDING_CHIP_COLORS = "bg-warn-soft text-warn-ink border-dashed border-warn-line";

export const SHIFT_STATUS_LABELS: Record<ShiftStatus, string> = {
  ASSIGNED: "Assigned",
  ADDITIONAL: "Additional",
  AVAILABLE: "Available",
};

export const API_URL = import.meta.env.VITE_API_URL || "";
