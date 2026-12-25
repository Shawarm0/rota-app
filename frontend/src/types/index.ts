export type Role = "SYSTEM_ADMIN" | "OWNER" | "MANAGER" | "EMPLOYEE";

// People who work shifts: employees (including assistant managers) and store managers
export const STAFF_ROLES = "EMPLOYEE,MANAGER";

export type RotaStatus = "DRAFT" | "PUBLISHED";

export type ShiftStatus =
  | "ASSIGNED"
  | "ADDITIONAL"
  | "AVAILABLE";

export type HolidayStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export interface Location {
  id: string;
  name: string;
  businessId?: string;
  _count?: { users: number };
  // People wanted each day, Monday first; 0 or missing means no target
  staffTargets?: number[];
  // How many weeks its new rotas cover; null uses the business's length
  rotaWeeks?: number | null;
  business?: { rotaWeeks: number };
  // What the store aims to spend on wages a week, in pence
  weeklyBudgetPence?: number | null;
  // Where the store is for clocking in, and how close staff must be (metres); null means anywhere
  latitude?: number | null;
  longitude?: number | null;
  clockRadiusMeters?: number | null;
}

// A preset for a shift's times, store and notes; no store means it applies to every store
export interface ShiftTemplate {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  notes: string | null;
  locationId: string | null;
  location: { id: string; name: string } | null;
}

// Something people do (Kitchen, Till), shared by every store. Not to be confused with Role, which is
// what they can do in the app. Staff whose role the viewer can't see come back without one (assistant
// managers get only the colour, with an empty name).
export interface JobRole {
  id: string;
  name: string;
  color: string;
  // How many each store wants each day, Monday first; a store that isn't here has no numbers
  needs?: { locationId: string; days: number[] }[];
  _count?: { users: number };
}

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  isAssistantManager?: boolean;
  businessId: string | null;
  locationId: string | null;
  location?: { id: string; name: string } | null;
  categoryId: string | null;
  category?: { id: string; name: string; color: string } | null;
  // Roles they can also do, besides that main one
  alsoRoles?: { categoryId: string }[];
  active?: boolean;
  phone?: string | null;
  // Their business, and what it calls its places of work (null means "store") (from /auth/me)
  business?: { id: string; name: string; placeWord: string | null; placeWordPlural: string | null; sharedStaff?: boolean; rotaWeeks?: number; features?: string[] } | null;
  // Phone alert groups they've switched off (from /auth/me)
  mutedAlerts?: string[];
  // Their own sidebar: page paths in order, and pages hidden; null is the normal layout (from /auth/me)
  navLayout?: NavLayout | null;
  // Two-step sign-in, for system admins
  twoStep?: { on: boolean; recoveryCodesLeft?: number };
  // Secret for their calendar feed link; null when the feed is off (from /auth/me)
  calendarToken?: string | null;
  // Other stores the owner lets a store manager see, and whether they can edit them
  storeAccess?: { locationId: string; canEdit: boolean }[];
  // Other stores they also work at, which can schedule them
  workStores?: { locationId: string }[];
  // Stores the signed-in person can change; null means every store (from /auth/me)
  editableStores?: { id: string; name: string }[] | null;
  // Stores whose calendar they can look at; null means every store (from /auth/me)
  calendarStores?: { id: string; name: string }[] | null;
}

export interface Business {
  id: string;
  name: string;
}

export interface Rota {
  id: string;
  businessId: string;
  locationId: string | null;
  location?: { id: string; name: string } | null;
  name: string | null;
  startDate: string;
  endDate: string;
  status: RotaStatus;
  shifts?: Shift[];
}

export interface Shift {
  id: string;
  rotaId: string;
  userId: string | null;
  user?: User;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
  notes: string | null;
  // Its own role, when that isn't just the person's main one
  categoryId?: string | null;
  category?: { id: string; name: string; color: string } | null;
  status: ShiftStatus;
  // Included on team calendar shifts; a shift without its own store belongs to its rota's
  rota?: { id: string; location?: { name: string } | null };
  // PENDING while someone from another store waits for their home store manager's approval
  crossStoreStatus?: "NONE" | "PENDING" | "APPROVED";
}

export interface HolidayRequest {
  id: string;
  userId: string;
  user?: User;
  shiftId: string | null;
  shift?: Shift;
  date: string;
  reason: string | null;
  status: HolidayStatus;
  createdAt: string;
  // Whether the signed-in manager can approve/reject this request
  canDecide?: boolean;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  body: string;
  read: boolean;
  data?: Record<string, unknown>;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface ApiError {
  error: {
    message: string;
    code: string;
    details?: Array<{ field: string; message: string }>;
  };
}

export interface NavLayout {
  order: string[];
  hidden: string[];
  // Their own categories, each with its pages in order; missing while they have the usual ones
  groups?: { id: string; label: string; items: string[] }[];
}
