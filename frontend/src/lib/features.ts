import { CalendarCheck, PoundSterling, BarChart3, Store, Tags, Timer, type LucideIcon } from "lucide-react";
import { term } from "./terms";

// The extras a business's plan can include, beyond rotas, staff, holidays and cover. The system admin
// switches them on per business; the server refuses anything that isn't on (backend/src/lib/features.ts).
export type Feature = "ROLES" | "TIMESHEETS" | "WAGES" | "AVAILABILITY" | "REPORTS" | "MULTI_STORE";

export const FEATURES: { id: Feature; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "ROLES", label: "Roles", hint: "Colour the rota by what people do, and see what each day still needs", icon: Tags },
  { id: "TIMESHEETS", label: "Timesheets and payroll", hint: "Clocking in and out, approving hours, pay rates and the payroll export", icon: Timer },
  { id: "WAGES", label: "Wage costs", hint: "Pay rates, what each rota costs, and weekly budgets", icon: PoundSterling },
  { id: "AVAILABILITY", label: "Staff availability", hint: "Staff say when they can't work, and the rota warns about it", icon: CalendarCheck },
  { id: "REPORTS", label: "Reports", hint: "Hours by person over any dates, to download as PDF or CSV", icon: BarChart3 },
  { id: "MULTI_STORE", label: `More than one ${term.store}`, hint: `Without it they can have one ${term.store}. Any they already have stay.`, icon: Store },
];
