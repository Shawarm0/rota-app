import type { DashboardData } from "../api/dashboard.api";
import { term } from "./terms";

export type ActivityEntry = DashboardData["recentActivity"][number];

export function formatActivityDate(dateStr: string) {
  const d = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = today.getTime() - date.getTime();
  if (diff < 86400000) return "Today";
  if (diff < 172800000) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function formatActivityTime(dateStr: string) {
  return new Date(dateStr).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

interface ShiftSnapshot {
  assignee: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
}

function shortDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

function describeShift(s: ShiftSnapshot) {
  return `${shortDate(s.date)}, ${s.startTime}–${s.endTime}${s.location ? ` at ${s.location}` : ""}`;
}

function whoseShift(s: ShiftSnapshot) {
  return s.assignee ? `${s.assignee}'s shift` : "an open shift";
}

// Lists what changed between two versions of a shift
function describeShiftChanges(before: ShiftSnapshot, after: ShiftSnapshot) {
  const changes: string[] = [];
  if (before.date !== after.date) changes.push(`${shortDate(before.date)} → ${shortDate(after.date)}`);
  if (before.startTime !== after.startTime || before.endTime !== after.endTime) {
    changes.push(`${before.startTime}–${before.endTime} → ${after.startTime}–${after.endTime}`);
  }
  if (before.assignee !== after.assignee) changes.push(`${before.assignee ?? "Open"} → ${after.assignee ?? "Open"}`);
  if (before.location !== after.location) changes.push(`${before.location ?? "No location"} → ${after.location ?? "No location"}`);
  const prefix = before.date === after.date ? `${shortDate(after.date)}: ` : "";
  return changes.length > 0 ? prefix + changes.join(", ") : `${describeShift(after)} (notes updated)`;
}

// Turns a log entry into a plain sentence, e.g. "edited Alice's shift"
export function describeActivity(log: ActivityEntry) {
  const d = log.details;
  if (log.action === "ADD_ADDITIONAL" && d?.date) {
    return {
      summary: d.assignee ? `added an additional shift for ${d.assignee}` : "added an open shift",
      detail: describeShift(d as unknown as ShiftSnapshot),
    };
  }
  if (log.action === "EDIT_SHIFT" && d?.before && d?.after) {
    const before = d.before as ShiftSnapshot;
    return { summary: `edited ${whoseShift(before)}`, detail: describeShiftChanges(before, d.after as ShiftSnapshot) };
  }
  if (log.action === "DELETE_SHIFT" && d?.date) {
    const shift = d as unknown as ShiftSnapshot;
    return { summary: `deleted ${whoseShift(shift)}`, detail: describeShift(shift) };
  }
  if (log.action === "REQUEST_COVER" && d?.date) {
    const notified = Number(d.notified ?? 0);
    return {
      summary: "requested cover for a shift",
      detail: `${describeShift(d as unknown as ShiftSnapshot)} · ${notified} ${notified === 1 ? "person" : "people"} notified`,
    };
  }
  if ((log.action === "APPROVE_CROSS_STORE" || log.action === "REJECT_CROSS_STORE") && d?.name) {
    const approved = log.action === "APPROVE_CROSS_STORE";
    return {
      summary: `${approved ? "approved" : "rejected"} ${d.name} working at another ${term.store}`,
      detail: `${d.when}${approved ? "" : " · now open for cover"}`,
    };
  }
  // System admin actions
  const name = typeof d?.name === "string" ? d.name : null;
  const roleWords: Record<string, string> = { OWNER: "an owner", MANAGER: `${term.aStore} manager`, EMPLOYEE: "an employee" };
  if (log.action === "SIGN_IN_AS") return { summary: `signed in as ${name ?? "someone"}`, detail: null };
  if (log.action === "UPDATE_ROLE" && name) {
    return { summary: `made ${name} ${roleWords[String(d?.role)] ?? "a new role"}`, detail: typeof d?.store === "string" ? d.store : null };
  }
  const item = typeof d?.name === "string" ? d.name : null;
  if (log.action === "BIN") return { summary: `deleted ${item ?? (log.entity === "Business" ? "a business" : "a person")}`, detail: "In the bin for 30 days" };
  if (log.action === "RESTORE") return { summary: `put ${item ?? "something"} back from the bin`, detail: null };
  if (log.entity === "Plan") return { summary: `${{ CREATE: "added", UPDATE: "changed", DELETE: "deleted" }[log.action] ?? "changed"} the ${item ?? ""} plan`, detail: null };
  if (log.action === "SET_PLAN" && item && "plan" in (d ?? {})) return { summary: d?.plan ? `put ${item} on the ${d.plan} plan` : `took ${item} off its plan`, detail: null };
  if (log.action === "PAYMENT" || log.action === "PAYMENT_REMOVED") {
    const amount = `£${(Number(d?.amountPence ?? 0) / 100).toFixed(2)}`;
    return { summary: log.action === "PAYMENT" ? `marked ${amount} from ${d?.business} as paid` : `removed a ${amount} payment from ${d?.business}`, detail: null };
  }
  if (log.entity === "Banner") return { summary: { CREATE: "put up a banner", UPDATE: "changed a banner", DELETE: "removed a banner" }[log.action] ?? "changed a banner", detail: typeof d?.message === "string" ? d.message : null };
  if (log.action === "CLOSE_ROTA") return { summary: "closed Rota, or set when it closes", detail: null };
  if (log.action === "OPEN_ROTA") return { summary: "opened Rota", detail: null };
  if (log.action === "TWO_STEP_ON") return { summary: "turned on two-step sign-in", detail: null };
  if (log.action === "TWO_STEP_OFF") return { summary: "turned off two-step sign-in", detail: null };
  if (log.action === "TWO_STEP_RESET") return { summary: `turned off two-step sign-in for ${item ?? "an admin"}`, detail: null };
  if (log.action === "PAUSE") return { summary: `paused ${d?.business ?? "a business"}`, detail: "No one in it can sign in" };
  if (log.action === "RESUME") return { summary: `resumed ${d?.business ?? "a business"}`, detail: null };
  if (log.action === "SET_NOTES") return { summary: `changed the notes on ${d?.business ?? "a business"}`, detail: null };
  if (log.action === "BULK") {
    const count = Number(d?.count ?? 0);
    const did = { deactivate: "deactivated", reactivate: "reactivated", "sign-out": "signed out" }[String(d?.what)] ?? "changed";
    return { summary: `${did} ${count} ${count === 1 ? "person" : "people"}`, detail: Array.isArray(d?.names) ? d.names.join(", ") : null };
  }
  if (log.action === "MESSAGE") {
    const count = Number(d?.count ?? 0);
    return { summary: `sent a message to ${count} ${count === 1 ? "person" : "people"}`, detail: typeof d?.title === "string" ? d.title : null };
  }
  if (log.action === "END_SESSION") return { summary: `ended one of ${name ?? "someone"}'s sign-ins`, detail: null };
  if (log.action === "ANNOUNCE") {
    const count = Number(d?.count ?? 0);
    return { summary: `sent an announcement to ${count} ${count === 1 ? "person" : "people"}`, detail: typeof d?.title === "string" ? d.title : null };
  }
  if (log.action === "EXPORT") return { summary: `downloaded ${d?.business ?? "a business"}'s data`, detail: null };
  if (log.action === "SIGN_OUT" && log.entity === "Business") {
    return { summary: `signed everyone at ${d?.business ?? "a business"} out`, detail: `${Number(d?.sessions ?? 0)} sign-ins ended` };
  }
  if (log.action === "SIGN_OUT") return { summary: "signed someone out of every device", detail: null };
  if (log.entity === "User") {
    if (log.action === "DISABLE") return { summary: "deactivated a person", detail: null };
    if (log.action === "ENABLE") return { summary: "reactivated a person", detail: null };
    if (log.action === "RESET_PASSWORD") return { summary: "set someone a new password", detail: null };
  }
  if (log.action === "COPY" && log.entity === "Rota") return { summary: "copied a rota", detail: null };
  if (log.action === "CLEAN_UP") {
    return { summary: d?.what === "sessions" ? "cleared out old sign-ins" : "cleared out old notifications", detail: `${Number(d?.removed ?? 0)} removed` };
  }
  if (log.entity === "Location" && name) {
    if (log.action === "CREATE") return { summary: `added the ${term.store} ${name}`, detail: null };
    if (log.action === "UPDATE") return { summary: d?.from ? `renamed ${d.from} to ${name}` : `changed the ${term.store} ${name}`, detail: null };
    if (log.action === "DELETE") return { summary: `deleted the ${term.store} ${name}`, detail: null };
  }

  // Time and pay
  if (log.entity === "TimeEntry") {
    if (log.action === "APPROVE") return { summary: "approved hours on the timesheet", detail: null };
    if (log.action === "EXPORT") return { summary: "exported hours for payroll", detail: null };
    if (log.action === "CREATE") return { summary: "added hours for someone who didn't clock in", detail: null };
    if (log.action === "UPDATE") return { summary: "changed someone's clocked hours", detail: null };
    if (log.action === "DELETE") return { summary: "deleted clocked hours", detail: null };
  }
  if (log.action === "SET_PAY_RATE" || log.action === "DELETE_PAY_RATE") return { summary: "changed a pay rate", detail: null };
  if (log.action === "SET_BUDGET") return { summary: `changed ${term.aStore}'s wage budget`, detail: null };
  if (log.action === "SET_PLAN") return { summary: "changed what a business's plan includes", detail: null };
  if (log.action === "SET_CLOCK_AREA") return { summary: "changed where staff can clock in", detail: null };
  if (log.entity === "Availability") return { summary: "updated their availability", detail: null };

  // Anything else, in plain words: "added a person", "changed a rota"
  const verbs: Record<string, string> = { CREATE: "added", UPDATE: "changed", DELETE: "deleted", PUBLISH: "published", APPROVE: "approved", REJECT: "declined" };
  const nouns: Record<string, string> = {
    User: "a person",
    Location: term.aStore,
    Rota: "a rota",
    Shift: "a shift",
    HolidayRequest: "a holiday",
    Business: "a business",
    Category: "a role",
    ShiftTemplate: "a template",
    Notification: "a notification",
  };
  const verb = verbs[log.action] ?? log.action.toLowerCase().replace(/_/g, " ");
  return { summary: `${verb} ${nouns[log.entity] ?? log.entity.toLowerCase()}`, detail: null };
}
