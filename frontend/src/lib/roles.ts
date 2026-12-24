import type { JobRole, Shift, User } from "../types";

export const ROLE_COLOURS = ["#5B5BD6", "#D97706", "#059669", "#DC2626", "#7C3AED", "#0891B2", "#EA580C", "#DB2777"];

// A colour no other role has yet
export const freeColour = (roles: JobRole[]) =>
  ROLE_COLOURS.find((c) => !roles.some((r) => r.color.toLowerCase() === c.toLowerCase())) ?? ROLE_COLOURS[roles.length % ROLE_COLOURS.length];

export const isMain = (p: User, roleId: string) => p.categoryId === roleId;
export const canDo = (p: User, roleId: string) => isMain(p, roleId) || !!p.alsoRoles?.some((a) => a.categoryId === roleId);

// How many of the role a store wants each day, Monday first; null when it hasn't said
export const needsAt = (role: JobRole, storeId: string | null | undefined) => (storeId && role.needs?.find((n) => n.locationId === storeId)?.days) || null;

// "2 a day", "1–2 a day"
export function needsLabel(days: number[]) {
  const lo = Math.min(...days);
  const hi = Math.max(...days);
  return lo === hi ? `${hi} a day` : `${lo}–${hi} a day`;
}

// A shift's role: its own if it was given one, otherwise the person's main one, or none
export const roleOfShift = (s: Pick<Shift, "category" | "user">) => s.category ?? s.user?.category ?? undefined;
