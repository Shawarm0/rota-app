import type { AdminBusinessStats, AdminStats, AdminWeek } from "../api/admin.api";
import { downloadCsv } from "./csv";
import { FEATURES } from "./features";

// What the admin's charts show, shared by desktop and phone

export type Metric = Exclude<keyof AdminWeek, "start">;

export const METRICS: { id: Metric; label: string; hint: string; unit?: string }[] = [
  { id: "people", label: "People using Rota", hint: "Anyone who opened it that week" },
  { id: "shifts", label: "Shifts", hint: "With someone on them, on published rotas" },
  { id: "hours", label: "Hours on the rota", hint: "Adding up those shifts", unit: "h" },
  { id: "unfilled", label: "Open shifts", hint: "With no one on them, on published rotas" },
  { id: "published", label: "Rotas published", hint: "When they were published" },
  { id: "newPeople", label: "New people", hint: "Accounts added" },
  { id: "holidays", label: "Holiday days asked for", hint: "When they were asked for" },
  { id: "clockIns", label: "Clock-ins", hint: "For businesses with timesheets" },
];

export const RANGES = [
  { value: "12", label: "12 weeks" },
  { value: "26", label: "6 months" },
  { value: "52", label: "1 year" },
] as const;
export type Range = (typeof RANGES)[number]["value"];

// "5 Oct", with the year when it isn't this one
export function weekLabel(start: string) {
  const d = new Date(`${start}T12:00:00`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
}
export const amount = (n: number, unit = "") => `${n.toLocaleString("en-GB")}${unit}`;

export const extraRows = (extras: AdminStats["extras"]) =>
  FEATURES.map((f) => {
    const x = extras.find((e) => e.id === f.id);
    return { ...f, on: x?.on ?? 0, using: x?.using ?? null };
  });

export function reachRows(r: AdminStats["reach"]) {
  return [
    { label: "Used Rota in the last 4 weeks", n: r.last28Days },
    { label: "Get alerts on their phone", n: r.alerts },
    { label: "Have the iPhone app", n: r.app },
    { label: "Get shifts in their own calendar", n: r.calendar },
    { label: "Have a profile picture", n: r.photo },
  ];
}

export function downloadWeeks(weeks: AdminWeek[], business?: string) {
  downloadCsv(`rota-weeks${business ? `-${business.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}`, [
    ["Week starting", ...METRICS.map((m) => m.label)],
    ...weeks.map((w) => [w.start, ...METRICS.map((m) => w[m.id])]),
  ]);
}

export function downloadBusinesses(businesses: AdminBusinessStats[]) {
  downloadCsv("rota-businesses", [
    ["Business", "Status", "Stores", "Active people", "Used it this week", "Last used", "Shifts this week", "Hours this week", "Open shifts", "Holidays waiting", "Rota published until", "Needs attention"],
    ...businesses.map((b) => [
      b.name,
      b.pausedAt ? "Paused" : "Active",
      b.stores,
      b.people,
      b.usedThisWeek,
      b.lastUsed,
      b.shiftsThisWeek,
      b.hoursThisWeek,
      b.openShifts,
      b.holidaysWaiting,
      b.scheduledUntil,
      b.issues.join("; "),
    ]),
  ]);
}
