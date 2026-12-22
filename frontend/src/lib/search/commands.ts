// The commands search understands: what to type, its quick key, and how its words are read.
// What each one does lives in components/search/useCommandPlan.ts.
import {
  dropFiller,
  takeDate,
  takeDateSpan,
  takePeriod,
  takePerson,
  takeStore,
  takeTimeRange,
  takeWeeks,
  takeWord,
  tokenize,
  unused,
  type DateSpan,
  type PersonLike,
  type PersonMatch,
  type StoreLike,
  type TemplateLike,
  type TimeRange,
  type Tokens,
} from "./parse";
import { term } from "../terms";

export interface Access {
  isOwner: boolean;
  isManager: boolean;
  isAssistantManager: boolean;
  canManageStaff: boolean;
  // Employees and store managers book their own holidays
  booksHolidays: boolean;
  multiStore: boolean;
  isSystemAdmin: boolean;
}

export type CommandId =
  | "add"
  | "open"
  | "move"
  | "remove"
  | "assign"
  | "approve"
  | "decline"
  | "holiday"
  | "cover"
  | "coverOpen"
  | "claim"
  | "newRota"
  | "publish"
  | "copy"
  | "hours"
  | "on"
  | "off"
  | "next"
  | "store"
  | "tab"
  | "go"
  | "export"
  | "theme"
  | "disable"
  | "enable"
  | "reset"
  | "edit"
  | "newTemplate"
  | "newPerson"
  | "readAll";

export interface CommandDef {
  id: CommandId;
  // First words that start it; the first is the one shown
  verbs: string[];
  // Two-letter shortcut
  key?: string;
  label: string;
  // What to type, with ‹parts› to fill and [optional] parts
  syntax: string;
  examples: string[];
  group: "Shifts" | "Requests" | "Rotas" | "Answers" | "Stores" | "People" | "You" | "App";
  // An answer shown in the box rather than something done
  ask?: boolean;
  can: (a: Access) => boolean;
  // Placeholders, in the order they're usually typed
  parts: string[];
}

const staff = (a: Access) => a.canManageStaff;
const managers = (a: Access) => a.isManager;
const anyone = () => true;

export const COMMANDS: CommandDef[] = [
  { id: "add", verbs: ["add", "+"], key: "as", label: "Add a shift", syntax: `add ‹person› ‹day› ‹time› [at ‹${term.store}›] ["note"]`, examples: ["add tom fri 9-5", "add megan sat early", "add @ben 14 dec 12-8 at ormskirk"], group: "Shifts", can: staff, parts: ["‹person›", "‹day›", "‹time›"] },
  { id: "open", verbs: ["open", "post"], key: "os", label: "Post an open shift", syntax: `open ‹day› ‹time› [at ‹${term.store}›] ["note"]`, examples: ["open sat 12-8", "open fri late at euxton"], group: "Shifts", can: staff, parts: ["‹day›", "‹time›"] },
  { id: "move", verbs: ["change", "move"], key: "es", label: "Change a shift", syntax: "edit ‹person or open› ‹day› [‹time›] to ‹changes›", examples: ["edit tom fri to 10-6", "edit tom fri to megan", "edit tom fri to open", "edit open sat 12-8 to tom additional", "edit megan sat to sun 12-8 at ormskirk"], group: "Shifts", can: staff, parts: ["‹person or open›", "‹day›", "to ‹changes›"] },
  { id: "remove", verbs: ["remove", "delete", "rm"], key: "rs", label: "Remove a shift", syntax: "remove ‹person or open› ‹day› [‹time›]", examples: ["remove tom fri", "remove open sat 12-8"], group: "Shifts", can: staff, parts: ["‹person›", "‹day›"] },
  { id: "assign", verbs: ["assign", "give"], key: "gs", label: "Give an open shift to someone", syntax: "assign ‹day› [‹time›] to ‹person›", examples: ["assign sat to tom", "give fri 12-8 to megan"], group: "Shifts", can: staff, parts: ["‹day›", "to ‹person›"] },
  { id: "approve", verbs: ["approve", "accept"], key: "ap", label: "Approve requests", syntax: "approve ‹person› | all", examples: ["approve tom", "approve all"], group: "Requests", can: staff, parts: ["‹person› or all"] },
  { id: "decline", verbs: ["decline", "reject", "deny"], key: "dr", label: "Decline requests", syntax: "decline ‹person› | all", examples: ["decline megan"], group: "Requests", can: staff, parts: ["‹person› or all"] },
  { id: "holiday", verbs: ["holiday", "leave", "book"], key: "rh", label: "Request holiday", syntax: "holiday ‹day or days› [\"reason\"]", examples: ["holiday 22-24 dec", "holiday fri", "holiday 29 dec for 3 days \"family\""], group: "You", can: (a) => a.booksHolidays, parts: ["‹day or days›"] },
  { id: "cover", verbs: ["cover", "cant make", "can't make"], key: "ac", label: "Can't make your shift", syntax: "cover ‹day› [‹time›] [\"reason\"]", examples: ["cover fri", "cover sat \"dentist\""], group: "You", can: (a) => a.booksHolidays, parts: ["‹day›"] },
  { id: "coverOpen", verbs: ["cover open", "ask team"], key: "at", label: "Ask the team to cover an open shift", syntax: `cover open ‹day› [‹time›] [at ‹${term.store}›]`, examples: ["cover open sat 12-8"], group: "Shifts", can: staff, parts: ["‹day›", "‹time›"] },
  { id: "claim", verbs: ["claim", "take", "pickup"], key: "cl", label: "Pick up an open shift", syntax: "claim ‹day› [‹time›]", examples: ["claim sat", "claim fri 12-8"], group: "You", can: (a) => !a.isSystemAdmin, parts: ["‹day›"] },
  { id: "newRota", verbs: ["new rota", "rota new"], key: "nr", label: "Start a new rota", syntax: `new rota [‹${term.store}›] [‹week›] [‹length›] ["name"]`, examples: ["new rota", "new rota ormskirk 14 dec", "new rota 4 weeks", "new rota \"Christmas\""], group: "Rotas", can: managers, parts: [`‹${term.store}›`, "‹week›", "‹length›"] },
  { id: "publish", verbs: ["publish"], key: "pr", label: "Publish a rota", syntax: `publish [‹${term.store}›] [‹week›]`, examples: ["publish", "publish euxton", "publish 14 dec"], group: "Rotas", can: managers, parts: [`‹${term.store}›`, "‹week›"] },
  { id: "copy", verbs: ["copy", "repeat"], key: "cr", label: "Copy a rota to another week", syntax: `copy [‹${term.store}›] [‹week›] to ‹week›`, examples: ["copy to 4 jan", "copy ormskirk 14 dec to 28 dec"], group: "Rotas", can: managers, parts: ["‹rota›", "to ‹week›"] },
  { id: "hours", verbs: ["hours", "hrs"], key: "hr", label: "Hours worked", syntax: `hours [‹person›] [‹period›] [at ‹${term.store}›]`, examples: ["hours", "hours tom nov", "hours last week"], group: "Answers", ask: true, can: anyone, parts: ["‹person›", "‹period›"] },
  { id: "on", verbs: ["on", "working", "who's on", "whos on", "who is on"], label: "Who's working", syntax: "on ‹day›", examples: ["on fri", "on tomorrow"], group: "Answers", ask: true, can: staff, parts: ["‹day›"] },
  { id: "off", verbs: ["off", "away", "who's off", "whos off", "who is off"], label: "Who's on holiday", syntax: "off ‹day›", examples: ["off today", "off 24 dec"], group: "Answers", ask: true, can: staff, parts: ["‹day›"] },
  { id: "next", verbs: ["next shift", "next", "when"], key: "ns", label: "Next shift", syntax: "next [‹person›]", examples: ["next", "next tom"], group: "Answers", ask: true, can: (a) => !a.isSystemAdmin, parts: ["‹person›"] },
  { id: "store", verbs: [...new Set(["store", term.store.toLowerCase()])], key: "ss", label: `Switch ${term.store}`, syntax: `${term.store} ‹${term.store}› | all`, examples: [`${term.store} ormskirk`, `${term.store} all`], group: "Stores", can: (a) => a.canManageStaff && a.multiStore, parts: [`‹${term.store}›`] },
  { id: "tab", verbs: ["tab"], key: "nt", label: `Open ${term.aStore} in its own tab`, syntax: `tab ‹${term.store}›`, examples: ["tab euxton"], group: "Stores", can: (a) => a.canManageStaff && a.multiStore, parts: [`‹${term.store}›`] },
  { id: "export", verbs: ["export", "download"], key: "ex", label: "Download an hours report", syntax: `export [‹period›] [pdf | csv] [at ‹${term.store}›]`, examples: ["export nov", "export last month csv"], group: "Answers", can: (a) => a.isManager || a.isAssistantManager, parts: ["‹period›", "pdf or csv"] },
  { id: "disable", verbs: ["disable", "deactivate"], label: "Deactivate someone", syntax: "disable ‹person›", examples: ["disable tom"], group: "People", can: managers, parts: ["‹person›"] },
  { id: "enable", verbs: ["enable", "reactivate"], label: "Reactivate someone", syntax: "enable ‹person›", examples: ["enable tom"], group: "People", can: managers, parts: ["‹person›"] },
  { id: "reset", verbs: ["reset"], label: "Reset someone's password", syntax: "reset ‹person›", examples: ["reset megan"], group: "People", can: staff, parts: ["‹person›"] },
  { id: "edit", verbs: ["edit"], label: "Edit a person or template", syntax: "edit ‹person or template›", examples: ["edit tom", "edit early"], group: "People", can: staff, parts: ["‹person or template›"] },
  { id: "newPerson", verbs: ["new person", "hire", "new employee"], key: "np", label: "Add an employee", syntax: "new person [‹first› ‹last›] [‹email›]", examples: ["new person Sam Patel sam@example.com"], group: "People", can: managers, parts: ["‹first› ‹last›", "‹email›"] },
  { id: "newTemplate", verbs: ["new template", "template"], key: "tp", label: "Make a shift template", syntax: `new template ‹name› ‹time› [at ‹${term.store}›]`, examples: ["new template Twilight 5-10"], group: "Shifts", can: managers, parts: ["‹name›", "‹time›"] },
  { id: "go", verbs: ["go", "goto"], key: "gt", label: "Go to a screen", syntax: "go ‹screen›", examples: ["go reports", "go settings"], group: "App", can: anyone, parts: ["‹screen›"] },
  { id: "theme", verbs: ["theme"], label: "Light, dark or system look", syntax: "theme dark | light | system", examples: ["theme dark"], group: "App", can: anyone, parts: ["dark, light or system"] },
  { id: "readAll", verbs: ["read all", "mark read"], label: "Mark notifications read", syntax: "read all", examples: ["read all"], group: "App", can: anyone, parts: [] },
];

export interface CommandMatch {
  def: CommandDef;
  // What was typed for the verb (or quick key)
  verb: string;
  rest: string;
  viaKey: boolean;
}

// "add tom fri", "as tom fri" (quick key), "who's on fri"
export function matchCommand(query: string, access: Access): CommandMatch | null {
  const q = query.replace(/^\s+/, "");
  if (!q || q.startsWith("@") || q.startsWith("#") || q.startsWith("/") || q.startsWith("?")) return null;
  const lower = q.toLowerCase();
  let best: CommandMatch | null = null;
  for (const def of COMMANDS) {
    if (!def.can(access)) continue;
    for (const v of def.verbs) {
      if ((lower === v || lower.startsWith(`${v} `)) && (!best || v.length > best.verb.length)) {
        best = { def, verb: q.slice(0, v.length), rest: q.slice(v.length).trim(), viaKey: false };
      }
    }
  }
  // "edit" with a day or "open" is about a shift: "edit open sat 12-8 to 1-9"
  if (best?.def.id === "edit" && /\b(open|today|tomorrow|tmrw|yesterday|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\d{1,2}\/\d{1,2}/i.test(best.rest)) {
    const move = COMMANDS.find((d) => d.id === "move")!;
    if (move.can(access)) return { ...best, def: move };
  }
  if (best && guard(best)) return best;
  const first = lower.split(/\s+/)[0];
  const byKey = COMMANDS.find((d) => d.key === first && d.can(access));
  if (byKey) return { def: byKey, verb: q.slice(0, first.length), rest: q.slice(first.length).trim(), viaKey: true };
  return null;
}

// Words that start a command but here are plain searches: "next mon" is a day, "open shifts" a screen
function guard(m: CommandMatch) {
  const r = m.rest.toLowerCase();
  if (m.def.id === "next") return !r || r === "shift" || r.startsWith("shift ") || !/^(mon|tue|wed|thu|fri|sat|sun|week|month)/.test(r);
  if (m.def.id === "open") return !/^shifts?$/.test(r) && !/^shifts? to cover/.test(r);
  if (m.def.id === "on" || m.def.id === "off") return !/^(call|holiday)$/.test(r);
  return true;
}

// Commands a half-typed first word could be: "ad" → add, "ap" → approve
export function suggestCommands(query: string, access: Access): CommandDef[] {
  const q = query.trim().toLowerCase();
  if (!q || q.includes(" ")) return [];
  return COMMANDS.filter((d) => d.can(access) && (d.verbs.some((v) => v.startsWith(q) && v !== q) || d.key === q));
}

// ---------- Reading a command's words ----------

export interface ReadData {
  people: PersonLike[];
  stores: StoreLike[];
  templates: TemplateLike[];
  meId?: string;
  now?: Date;
}

export interface Args {
  tokens: Tokens;
  person?: PersonMatch | null;
  me?: boolean;
  everyone?: boolean;
  openShift?: boolean;
  date?: Date | null;
  toDate?: Date | null;
  // How long a new rota is
  weeks?: number | null;
  span?: DateSpan | null;
  period?: (DateSpan & { label: string }) | null;
  time?: TimeRange | null;
  // A shift change's new values (typed after "to")
  newTime?: TimeRange | null;
  newPerson?: PersonMatch | null;
  newMe?: boolean;
  newStore?: StoreLike | null;
  newStatus?: "ASSIGNED" | "ADDITIONAL" | "AVAILABLE" | null;
  store?: StoreLike | null;
  allStores?: boolean;
  note?: string | null;
  format?: "pdf" | "csv" | null;
  theme?: "dark" | "light" | "system" | null;
  template?: TemplateLike | null;
  name?: string | null;
  email?: string | null;
  // Words that weren't understood
  leftover: string[];
}

const IGNORE = new Set(["to", "at", "in", "-", "me", "my", "i"]);

// Splits the words after "to": "move tom fri to sat", "copy 14 dec to 28 dec", "assign sat to tom"
function splitAtTo(t: Tokens): Tokens | null {
  const i = t.words.findIndex((w, k) => !t.used[k] && w.toLowerCase() === "to");
  if (i < 0) return null;
  const after: Tokens = { words: t.words.slice(i + 1), used: t.used.slice(i + 1), note: null };
  for (let k = i; k < t.words.length; k++) t.used[k] = true;
  return after;
}

export function readArgs(id: CommandId, rest: string, data: ReadData): Args {
  const now = data.now ?? new Date();
  const t = tokenize(rest);
  dropFiller(t);
  const a: Args = { tokens: t, leftover: [], note: t.note };
  const meWord = () => {
    const w = takeWord(t, ["me", "my", "myself", "mine", "i"] as const);
    if (w) a.me = true;
  };

  switch (id) {
    case "add":
    case "open":
    case "remove": {
      a.store = takeStore(t, data.stores);
      a.time = takeTimeRange(t, data.templates);
      a.date = takeDate(t, now);
      if (id !== "open") {
        a.openShift = !!takeWord(t, ["open", "nobody", "anyone", "unassigned"] as const);
        meWord();
        if (!a.openShift && !a.me) a.person = takePerson(t, data.people);
      }
      a.store ??= takeStore(t, data.stores, { allowBare: true });
      break;
    }
    case "move": {
      // Before "to": whose shift, the day, and (to pick one) its time or store.
      // After: any of a new time, day, person, "open", store, type (assigned or additional) and note.
      const after = splitAtTo(t);
      if (after) {
        const STATUS = { open: "AVAILABLE", unassigned: "AVAILABLE", nobody: "AVAILABLE", assigned: "ASSIGNED", additional: "ADDITIONAL", extra: "ADDITIONAL" } as const;
        const status = () => {
          const w = takeWord(after, Object.keys(STATUS) as (keyof typeof STATUS)[]);
          return w ? STATUS[w] : null;
        };
        a.newStatus = status();
        a.newStore = takeStore(after, data.stores);
        a.newTime = takeTimeRange(after, data.templates);
        a.toDate = takeDate(after, now);
        a.newMe = !!takeWord(after, ["me", "myself"] as const);
        if (!a.newMe && a.newStatus !== "AVAILABLE") a.newPerson = takePerson(after, data.people);
        a.newStore ??= takeStore(after, data.stores, { allowBare: true });
        a.newStatus ??= status();
      }
      a.store = takeStore(t, data.stores);
      a.time = takeTimeRange(t, data.templates);
      a.date = takeDate(t, now);
      a.openShift = !!takeWord(t, ["open", "unassigned"] as const);
      meWord();
      if (!a.openShift && !a.me) a.person = takePerson(t, data.people);
      if (after) a.leftover.push(...unused(after));
      break;
    }
    case "assign": {
      const after = splitAtTo(t);
      a.time = takeTimeRange(t, data.templates);
      a.date = takeDate(t, now);
      a.store = takeStore(t, data.stores);
      if (after) {
        a.person = takePerson(after, data.people);
        a.leftover.push(...unused(after));
      } else a.person = takePerson(t, data.people);
      break;
    }
    case "approve":
    case "decline": {
      a.everyone = !!takeWord(t, ["all", "everything", "everyone"] as const);
      if (!a.everyone) a.person = takePerson(t, data.people);
      break;
    }
    case "holiday": {
      a.span = takeDateSpan(t, now);
      // Words left over are the reason, if there's no quoted one
      if (!a.note) {
        const left = unused(t).filter((w) => !IGNORE.has(w.toLowerCase()));
        if (left.length) a.note = left.join(" ");
        t.used = t.used.map(() => true);
      }
      break;
    }
    case "cover": {
      a.time = takeTimeRange(t, data.templates);
      a.date = takeDate(t, now);
      meWord();
      takeWord(t, ["shift", "my"] as const);
      // "cover open …" is the managers' command; staff are pointed to "claim"
      a.openShift = !!takeWord(t, ["open"] as const);
      // Words left over are the reason, if there's no quoted one
      if (!a.note) {
        const left = unused(t).filter((w) => !IGNORE.has(w.toLowerCase()));
        if (left.length) a.note = left.join(" ");
        t.used = t.used.map(() => true);
      }
      break;
    }
    case "coverOpen":
    case "claim": {
      a.store = id === "coverOpen" ? takeStore(t, data.stores) : null;
      a.time = takeTimeRange(t, data.templates);
      a.date = takeDate(t, now);
      meWord();
      a.store ??= id === "coverOpen" ? takeStore(t, data.stores, { allowBare: true }) : null;
      break;
    }
    case "newRota":
    case "publish": {
      // Before the date, which would read "4" as a day
      if (id === "newRota") a.weeks = takeWeeks(t);
      a.store = takeStore(t, data.stores, { allowBare: true });
      a.date = takeDate(t, now);
      a.name = a.note;
      break;
    }
    case "copy": {
      const after = splitAtTo(t);
      if (after) a.toDate = takeDate(after, now);
      a.store = takeStore(t, data.stores, { allowBare: true });
      a.date = takeDate(t, now);
      if (after) a.leftover.push(...unused(after));
      break;
    }
    case "hours":
    case "export": {
      a.format = takeWord(t, ["pdf", "csv"] as const);
      a.store = takeStore(t, data.stores);
      a.period = takePeriod(t, now);
      meWord();
      if (!a.me && id === "hours") a.person = takePerson(t, data.people);
      a.store ??= takeStore(t, data.stores, { allowBare: true });
      takeWord(t, ["hours", "report"] as const);
      break;
    }
    case "on":
    case "off": {
      a.date = takeDate(t, now);
      a.store = takeStore(t, data.stores, { allowBare: true });
      break;
    }
    case "next": {
      takeWord(t, ["shift"] as const);
      meWord();
      if (!a.me) a.person = takePerson(t, data.people);
      break;
    }
    case "store":
    case "tab": {
      a.allStores = id === "store" && !!takeWord(t, ["all", "every", "everything"] as const);
      if (!a.allStores) a.store = takeStore(t, data.stores, { allowBare: true });
      break;
    }
    case "theme": {
      const w = takeWord(t, ["dark", "light", "system", "auto"] as const);
      a.theme = w === "auto" ? "system" : w;
      break;
    }
    case "disable":
    case "enable":
    case "reset": {
      a.person = takePerson(t, data.people);
      break;
    }
    case "edit": {
      a.person = takePerson(t, data.people);
      if (!a.person?.person) {
        const w = unused(t).join(" ").toLowerCase();
        a.template = w ? (data.templates.find((tp) => tp.name.toLowerCase() === w) ?? data.templates.find((tp) => tp.name.toLowerCase().startsWith(w)) ?? null) : null;
        if (a.template) t.used = t.used.map(() => true);
      }
      break;
    }
    case "newTemplate": {
      a.store = takeStore(t, data.stores);
      a.time = takeTimeRange(t, []);
      const left = unused(t);
      a.name = a.note ?? (left.length ? left.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : null);
      t.used = t.used.map(() => true);
      break;
    }
    case "newPerson": {
      const words = unused(t);
      a.email = words.find((w) => w.includes("@")) ?? null;
      const names = words.filter((w) => !w.includes("@"));
      a.name = names.length ? names.join(" ") : null;
      t.used = t.used.map(() => true);
      break;
    }
    case "go": {
      a.name = unused(t).join(" ") || null;
      t.used = t.used.map(() => true);
      break;
    }
    case "readAll":
      break;
  }
  a.leftover.push(...unused(t).filter((w) => !IGNORE.has(w.toLowerCase())));
  return a;
}
