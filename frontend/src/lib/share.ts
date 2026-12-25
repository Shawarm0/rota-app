import { shiftHours, formatHours } from "./time";
import type { Shift } from "../types";

// Whether the phone has a share sheet to offer
export const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

// One of your shifts as a message, for whoever wants to know when you're working
export function shareShift(shift: Shift) {
  const day = new Date(shift.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const store = shift.location ?? shift.rota?.location?.name;
  const text = `I'm working ${day}, ${shift.startTime} to ${shift.endTime} (${formatHours(shiftHours(shift.startTime, shift.endTime))})${store ? ` at ${store}` : ""}.`;
  // Closing the share sheet without picking anything counts as an error
  navigator.share({ text }).catch(() => {});
}
