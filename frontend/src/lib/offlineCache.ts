import { dehydrate, hydrate, type QueryClient } from "@tanstack/react-query";
import { isSignedInAs } from "./signInAs";
import { toDateString } from "./dateUtils";
import type { HolidayRequest, Location, User } from "../types";

// The last rota seen, kept on the phone: the app opens straight to it instead of grey boxes, and it's
// there with no signal. Everything is fetched again as soon as it can be.
//
// Only what someone needs to know about their work: shifts, days off, open shifts and notifications.
// Never pay, timesheets, or anyone's contact details. It belongs to whoever is signed in, and goes when
// they sign out.

const KEEP = new Set(["myShifts", "allShifts", "availableShifts", "whoIsOn", "holidays", "approvedHolidays", "locations", "notifications", "unreadCount", "myClock"]);
const KEY = "offline";
const VERSION = 1;
const MAX_AGE = 7 * 86_400_000;
const MAX_QUERIES = 40;
// Browsers give a site about 5 MB; past this the copy isn't kept
const MAX_SIZE = 1_500_000;

interface Saved {
  version: number;
  userId: string;
  at: number;
  state: ReturnType<typeof dehydrate>;
}

let forgotten = false;

export function forgetOffline() {
  forgotten = true;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing kept
  }
}

// Whether a list belongs in the copy. Managers' lists of holiday requests are other people's.
const keeps = (key: readonly unknown[], user: User) =>
  KEEP.has(String(key[0])) && (key[0] !== "holidays" || (user.role === "EMPLOYEE" && !user.isAssistantManager));

// What's private in those lists stays off the phone: why someone else is off, and a store's wage budget
function withoutPrivate(key: unknown, data: unknown, userId: string) {
  if (!Array.isArray(data)) return data;
  if (key === "approvedHolidays") return (data as HolidayRequest[]).map((h) => (h.userId === userId ? h : { ...h, reason: null }));
  if (key === "locations") return (data as Location[]).map((l) => ({ ...l, weeklyBudgetPence: null }));
  return data;
}

function restore(client: QueryClient, user: User) {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Saved;
    if (saved.version !== VERSION || saved.userId !== user.id || Date.now() - saved.at > MAX_AGE) return localStorage.removeItem(KEY);
    // Clocked in yesterday says nothing about today
    const today = toDateString(new Date());
    saved.state.queries = saved.state.queries.filter((q) => q.queryKey[0] !== "myClock" || toDateString(new Date(q.state.dataUpdatedAt)) === today);
    hydrate(client, saved.state);
  } catch {
    localStorage.removeItem(KEY);
  }
}

function save(client: QueryClient, user: User) {
  const state = dehydrate(client, { shouldDehydrateQuery: (q) => q.state.status === "success" && keeps(q.queryKey, user), shouldDehydrateMutation: () => false });
  if (!state.queries.length) return;
  state.queries = state.queries
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .slice(0, MAX_QUERIES)
    .map((q) => ({ ...q, state: { ...q.state, data: withoutPrivate(q.queryKey[0], q.state.data, user.id) } }));
  try {
    const text = JSON.stringify({ version: VERSION, userId: user.id, at: Date.now(), state } satisfies Saved);
    if (text.length <= MAX_SIZE) localStorage.setItem(KEY, text);
  } catch {
    // Full, or not allowed: there's just no copy
  }
}

// Reads the copy back before the first screen is drawn, then keeps it up to date.
export function keepOffline(client: QueryClient, currentUser: () => User | null) {
  // A system admin looking at someone else's account leaves nothing behind
  if (isSignedInAs()) return;
  const user = currentUser();
  if (user) restore(client, user);
  else forgetOffline();
  // Kept in memory as long as it's kept on the phone, or leaving a page would drop it from the copy
  for (const key of KEEP) client.setQueryDefaults([key], { gcTime: MAX_AGE });

  let timer: number | null = null;
  const saveNow = () => {
    if (timer) window.clearTimeout(timer);
    timer = null;
    const now = currentUser();
    if (now && !isSignedInAs()) {
      forgotten = false;
      save(client, now);
    }
  };
  client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success" || !KEEP.has(String(e.query.queryKey[0]))) return;
    timer ??= window.setTimeout(saveNow, 1500);
  });
  // Put away, perhaps for good
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && !forgotten) saveNow();
  });
}
