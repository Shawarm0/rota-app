// Reading typed search text: times ("9-5", "7:30am-3pm"), days and ranges ("fri", "22-24 dec"),
// periods ("nov", "last week"), people, stores and shift templates. No React here, so it's easy to test.
import { parseDateQuery } from "../dateQuery";

export interface PersonLike {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  locationId?: string | null;
  active?: boolean;
  // Other stores they also work at
  workStores?: { locationId: string }[];
}
export interface StoreLike {
  id: string;
  name: string;
}
export interface TemplateLike {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  locationId: string | null;
  location?: { name: string } | null;
  notes?: string | null;
}

export interface TimeRange {
  start: string;
  end: string;
  // Read from a shift template's name, e.g. "early"
  template?: TemplateLike;
}
export interface DateSpan {
  from: Date;
  to: Date;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const pad = (n: number) => String(n).padStart(2, "0");
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = (d: Date) => plusDays(startOfDay(d), -((d.getDay() + 6) % 7));
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ---------- Times ----------

const TIME = /^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/;

function readTime(raw: string): { h: number; m: number; mer: "am" | "pm" | null } | null {
  const t = raw.toLowerCase().replace(/\.(?=\d{2})/, ":").match(TIME);
  if (!t) return null;
  let h = Number(t[1]);
  const m = t[2] ? Number(t[2]) : 0;
  if (m > 59 || h > 24) return null;
  const mer = t[3] ? (t[3].startsWith("a") ? "am" : "pm") : null;
  if (mer && (h < 1 || h > 12)) return null;
  if (mer === "pm" && h < 12) h += 12;
  if (mer === "am" && h === 12) h = 0;
  return { h, m, mer };
}
const hhmm = (mins: number) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

// "9-5" → 09:00–17:00, "7-3" → 07:00–15:00, "4-10" → 16:00–22:00, "6-14" → 06:00–14:00,
// "9:30am-5:15pm", "0930-1715". Times without am/pm are read the way shifts usually run.
export function parseTimeRange(raw: string): TimeRange | null {
  const parts = raw.toLowerCase().replace(/[–—]/g, "-").split("-");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const a = readTime(parts[0]);
  const b = readTime(parts[1]);
  if (!a || !b) return null;
  let start = a.h * 60 + a.m;
  let end = b.h * 60 + b.m;
  if (!a.mer && !b.mer) {
    // 24-hour if either side says so (an hour over 12, or written with a leading zero)
    const twentyFour = a.h > 12 || b.h > 12 || /^0\d/.test(parts[0]) || /^0\d/.test(parts[1]);
    if (!twentyFour) {
      if (a.h < 6) start += 12 * 60;
      if (end <= start) end += 12 * 60;
    }
  } else if (!a.mer && b.mer === "pm" && start + 12 * 60 < end) {
    // "1-5pm" → 13:00–17:00
    start += 12 * 60;
  } else if (a.mer && !b.mer && end <= start && end + 12 * 60 > start) {
    end += 12 * 60;
  }
  if (end === 24 * 60) end = 24 * 60 - 1;
  if (start >= end || end > 24 * 60) return null;
  return { start: hhmm(start), end: hhmm(end) };
}

// Minutes between two "HH:MM" times
export const minutesBetween = (start: string, end: string) => {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
};
export const formatLength = (mins: number) => (mins % 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins / 60}h`);

// ---------- Tokens ----------

export interface Tokens {
  words: string[];
  used: boolean[];
  // Text in quotes, or after "note"
  note: string | null;
}

// Joins "9 - 5" and "9 to 5" into one word, keeps quoted text apart
export function tokenize(text: string): Tokens {
  // Commas just separate changes: "to megan, 10-6, ormskirk"
  let rest = text.replace(/[–—]/g, "-");
  let note: string | null = null;
  const quoted = rest.match(/"([^"]*)"?/);
  if (quoted) {
    note = quoted[1].trim() || null;
    rest = rest.replace(quoted[0], " ");
  } else {
    const after = rest.match(/(?:^|\s)note:?\s+(.+)$/i);
    if (after) {
      note = after[1].trim();
      rest = rest.slice(0, after.index);
    }
  }
  rest = rest
    .replace(/,/g, " ")
    .replace(/(?<![\d/.:-])(\d{1,2}(?::?\d{2})?(?:am|pm|a|p)?)\s*(?:-|to|till|until)\s*(?=\d)/gi, "$1-")
    .replace(/\s+/g, " ")
    .trim();
  const words = rest ? rest.split(" ") : [];
  return { words, used: words.map(() => false), note };
}

export const unused = (t: Tokens) => t.words.filter((_, i) => !t.used[i]);
const take = (t: Tokens, from: number, n: number) => {
  for (let i = from; i < from + n; i++) t.used[i] = true;
};
const free = (t: Tokens, i: number) => i >= 0 && i < t.words.length && !t.used[i];

// Little words people type that don't change the meaning: "add a shift for tom on fri from 9-5"
const FILLER = new Set(["a", "an", "the", "shift", "shifts", "for", "on", "from", "please", "of", "with", "do", "is", "are", "who", "who's", "whos", "and"]);
export function dropFiller(t: Tokens) {
  t.words.forEach((w, i) => {
    if (FILLER.has(w.toLowerCase())) t.used[i] = true;
  });
}

// ---------- Days and ranges ----------

const monthIndex = (w: string) => MONTHS.indexOf(w.toLowerCase().slice(0, 3));
const isMonthWord = (w: string) => /^[a-z]+$/i.test(w) && monthIndex(w) >= 0 && (w.length === 3 || "january february march april may june july august september october november december sept".includes(w.toLowerCase()));

// "3 jan" typed in December means next January, not eleven months ago
function ahead(d: Date, text: string, now: Date) {
  const typedYear = /\d{4}|\/\d{2,4}$|\.\d{2,4}$/.test(text);
  if (typedYear || !/[a-z]{3}|\//i.test(text) || /^(today|yesterday|tomorrow|tmrw|next )/.test(text)) return d;
  return now.getTime() - d.getTime() > 60 * 86_400_000 ? new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()) : d;
}

// A day somewhere in the words ("fri", "next mon", "14 dec", "14/12"), taken out of them
export function takeDate(t: Tokens, now = new Date()): Date | null {
  for (let i = 0; i < t.words.length; i++) {
    for (let n = 3; n >= 1; n--) {
      if (![...Array(n)].every((_, k) => free(t, i + k))) continue;
      const text = t.words.slice(i, i + n).join(" ");
      const d = parseDateQuery(text, now);
      if (d && !isNaN(d.getTime())) {
        take(t, i, n);
        return startOfDay(ahead(d, text.toLowerCase(), now));
      }
    }
  }
  return null;
}

// A range of days: "22-24 dec", "22 dec - 3 jan", "fri-sun", "22 dec for 3 days", "next week",
// or one day. Taken out of the words.
export function takeDateSpan(t: Tokens, now = new Date()): DateSpan | null {
  const w = t.words.map((x) => x.toLowerCase());
  for (let i = 0; i < w.length; i++) {
    if (!free(t, i)) continue;
    // "this week", "next week"
    if ((w[i] === "this" || w[i] === "next") && w[i + 1] === "week" && free(t, i + 1)) {
      const mon = plusDays(mondayOf(now), w[i] === "next" ? 7 : 0);
      take(t, i, 2);
      return { from: mon, to: plusDays(mon, 6) };
    }
    // "22-24 dec"
    const nums = w[i].match(/^(\d{1,2})-(\d{1,2})$/);
    if (nums && free(t, i + 1) && w[i + 1] && isMonthWord(w[i + 1])) {
      const year = w[i + 2] && /^\d{4}$/.test(w[i + 2]) && free(t, i + 2) ? Number(w[i + 2]) : null;
      const from = parseDateQuery(`${nums[1]} ${w[i + 1]}${year ? ` ${year}` : ""}`, now);
      const to = parseDateQuery(`${nums[2]} ${w[i + 1]}${year ? ` ${year}` : ""}`, now);
      if (from && to && to >= from) {
        take(t, i, year ? 3 : 2);
        return { from: startOfDay(from), to: startOfDay(to) };
      }
    }
    // "fri-sun"
    const days = w[i].match(/^([a-z]{3})[a-z]*-([a-z]{3})[a-z]*$/);
    if (days && DAYS.includes(days[1]) && DAYS.includes(days[2])) {
      const from = parseDateQuery(days[1], now);
      if (from) {
        let to = plusDays(from, (DAYS.indexOf(days[2]) - DAYS.indexOf(days[1]) + 7) % 7);
        if (to < from) to = plusDays(to, 7);
        take(t, i, 1);
        return { from: startOfDay(from), to: startOfDay(to) };
      }
    }
  }
  const from = takeDate(t, now);
  if (!from) return null;
  // "... - 3 jan", "... to 3 jan", "... until fri"
  const idx = t.words.findIndex((x, i) => free(t, i) && ["-", "to", "till", "until", "through"].includes(x.toLowerCase()));
  if (idx >= 0) {
    const after: Tokens = { words: t.words.slice(idx + 1), used: t.used.slice(idx + 1), note: null };
    const to = takeDate(after, from);
    if (to && to >= from) {
      t.used[idx] = true;
      after.used.forEach((u, k) => u && (t.used[idx + 1 + k] = true));
      return { from, to };
    }
  }
  // "for 3 days", "3 days"
  for (let i = 0; i < t.words.length; i++) {
    if (!free(t, i)) continue;
    const m = t.words[i].match(/^(\d{1,2})$/);
    if (m && /^days?$/i.test(t.words[i + 1] ?? "") && free(t, i + 1)) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 60) {
        take(t, i, 2);
        if (i > 0 && t.words[i - 1].toLowerCase() === "for") t.used[i - 1] = true;
        return { from, to: plusDays(from, n - 1) };
      }
    }
  }
  return { from, to: from };
}

// A period for hours and exports: "nov", "november 2026", "this month", "last week", or a range.
// Defaults to nothing (the caller picks).
export function takePeriod(t: Tokens, now = new Date()): (DateSpan & { label: string }) | null {
  const w = t.words.map((x) => x.toLowerCase());
  for (let i = 0; i < w.length; i++) {
    if (!free(t, i)) continue;
    if ((w[i] === "this" || w[i] === "last" || w[i] === "next") && free(t, i + 1) && (w[i + 1] === "week" || w[i + 1] === "month")) {
      const shift = w[i] === "last" ? -1 : w[i] === "next" ? 1 : 0;
      take(t, i, 2);
      if (w[i + 1] === "week") {
        const mon = plusDays(mondayOf(now), shift * 7);
        return { from: mon, to: plusDays(mon, 6), label: `${w[i]} week` };
      }
      const from = new Date(now.getFullYear(), now.getMonth() + shift, 1);
      return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 0), label: from.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) };
    }
    if (isMonthWord(w[i]) && !(i > 0 && /^\d{1,2}$/.test(w[i - 1])) && !/^\d{1,2}$/.test(w[i + 1] ?? "")) {
      const year = w[i + 1] && /^\d{4}$/.test(w[i + 1]) && free(t, i + 1) ? Number(w[i + 1]) : null;
      const mi = monthIndex(w[i]);
      // Without a year: the latest such month that has started
      const y = year ?? (mi > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear());
      take(t, i, year ? 2 : 1);
      const from = new Date(y, mi, 1);
      return { from, to: new Date(y, mi + 1, 0), label: from.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) };
    }
  }
  const span = takeDateSpan(t, now);
  return span ? { ...span, label: span.from.getTime() === span.to.getTime() ? "that day" : "those days" } : null;
}

// ---------- Times and templates ----------

export function takeTimeRange(t: Tokens, templates: TemplateLike[] = []): TimeRange | null {
  for (let i = 0; i < t.words.length; i++) {
    if (!free(t, i)) continue;
    const r = parseTimeRange(t.words[i]);
    if (r) {
      take(t, i, 1);
      return r;
    }
  }
  // A shift template by name: "early", "late close"
  for (let i = 0; i < t.words.length; i++) {
    if (!free(t, i)) continue;
    const word = t.words[i].toLowerCase();
    if (word.length < 3) continue;
    const exact = templates.filter((tp) => tp.name.toLowerCase() === word);
    const starts = templates.filter((tp) => tp.name.toLowerCase().split(/\s+/)[0].startsWith(word));
    const pick = exact.length === 1 ? exact[0] : starts.length === 1 ? starts[0] : null;
    if (pick) {
      take(t, i, 1);
      // Take the rest of a two-word name too
      const second = pick.name.toLowerCase().split(/\s+/)[1];
      if (second && free(t, i + 1) && second.startsWith(t.words[i + 1]?.toLowerCase() ?? "\u0000")) take(t, i + 1, 1);
      return { start: pick.startTime, end: pick.endTime, template: pick };
    }
  }
  return null;
}

// ---------- People and stores ----------

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9@.]+/g, "");

export interface PersonMatch {
  person: PersonLike | null;
  // Several people fit: the choices
  choices: PersonLike[];
  // The words that were read as a name
  typed: string;
}

// A person by "@name", first name, last name or both. Prefers an exact first name.
export function takePerson(t: Tokens, people: PersonLike[], opts: { allowBare?: boolean } = {}): PersonMatch | null {
  const allowBare = opts.allowBare ?? true;
  const fits = (p: PersonLike, a: string, b?: string) => {
    const f = norm(p.firstName);
    const l = norm(p.lastName);
    if (b !== undefined) return f.startsWith(a) && l.startsWith(b);
    return f.startsWith(a) || l.startsWith(a) || (a.includes("@") && (p.email ?? "").toLowerCase().startsWith(a));
  };
  for (let i = 0; i < t.words.length; i++) {
    if (!free(t, i)) continue;
    const forced = t.words[i].startsWith("@");
    const a = norm(t.words[i].replace(/^@/, ""));
    if (!a || (!forced && (!allowBare || a.length < 2))) continue;
    // Two words: first and last name
    if (free(t, i + 1)) {
      const b = norm(t.words[i + 1]);
      const both = b ? people.filter((p) => fits(p, a, b)) : [];
      if (both.length) {
        take(t, i, 2);
        return pick(both, a, `${t.words[i]} ${t.words[i + 1]}`);
      }
    }
    const one = people.filter((p) => fits(p, a));
    if (one.length || forced) {
      take(t, i, 1);
      return pick(one, a, t.words[i]);
    }
  }
  return null;
}
function pick(list: PersonLike[], first: string, typed: string): PersonMatch {
  const active = list.filter((p) => p.active !== false);
  const pool = active.length ? active : list;
  const exact = pool.filter((p) => norm(p.firstName) === first);
  if (pool.length === 1) return { person: pool[0], choices: pool, typed };
  if (exact.length === 1) return { person: exact[0], choices: pool, typed };
  return { person: null, choices: pool.slice(0, 6), typed };
}

// "at ormskirk", "in euxton", "#skelm", or (bare) a word that starts a store's name
export function takeStore(t: Tokens, stores: StoreLike[], opts: { allowBare?: boolean } = {}): StoreLike | null {
  const find = (word: string) => {
    const w = norm(word.replace(/^#/, ""));
    if (w.length < 2) return null;
    const hits = stores.filter((s) => norm(s.name).startsWith(w));
    return hits.length === 1 ? hits[0] : (hits.find((s) => norm(s.name) === w) ?? null);
  };
  for (let i = 0; i < t.words.length; i++) {
    if (!free(t, i)) continue;
    const w = t.words[i].toLowerCase();
    if ((w === "at" || w === "in") && free(t, i + 1)) {
      const s = find(t.words[i + 1]);
      if (s) {
        take(t, i, 2);
        return s;
      }
    }
    if (w.startsWith("#")) {
      const s = find(w);
      if (s) {
        take(t, i, 1);
        return s;
      }
    }
  }
  if (opts.allowBare) {
    for (let i = 0; i < t.words.length; i++) {
      if (!free(t, i) || t.words[i].length < 3) continue;
      const s = find(t.words[i]);
      if (s) {
        take(t, i, 1);
        return s;
      }
    }
  }
  return null;
}

// One of a few words, e.g. "pdf" or "csv"; taken out of the words
// A length in weeks: "4 weeks", "1 week", "for 6 weeks"
export function takeWeeks(t: Tokens): number | null {
  for (let i = 0; i < t.words.length - 1; i++) {
    if (!free(t, i) || !free(t, i + 1) || !/^\d{1,2}$/.test(t.words[i]) || !/^(weeks?|wks?)$/i.test(t.words[i + 1])) continue;
    const lead = i > 0 && free(t, i - 1) && t.words[i - 1].toLowerCase() === "for" ? 1 : 0;
    take(t, i - lead, 2 + lead);
    return Number(t.words[i]);
  }
  return null;
}

export function takeWord<T extends string>(t: Tokens, options: readonly T[]): T | null {
  for (let i = 0; i < t.words.length; i++) {
    if (!free(t, i)) continue;
    const w = t.words[i].toLowerCase() as T;
    if (options.includes(w)) {
      take(t, i, 1);
      return w;
    }
  }
  return null;
}
