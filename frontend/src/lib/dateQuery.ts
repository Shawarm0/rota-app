import { addDays, getMonday, toDateString } from "./dateUtils";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

// "today", "tomorrow", "fri", "next mon", "14 dec", "14/12", "2026-12-14" → a date
export function parseDateQuery(raw: string, now = new Date()): Date | null {
  const q = raw.trim().toLowerCase();
  if (!q) return null;
  if (q === "today") return now;
  if (q === "tomorrow" || q === "tmrw") return addDays(now, 1);
  if (q === "yesterday") return addDays(now, -1);
  const next = q.startsWith("next ");
  const dayWord = q.replace(/^next /, "").slice(0, 3);
  const di = DAYS.indexOf(dayWord);
  if (di >= 0 && /^(next )?[a-z]+$/.test(q)) {
    const monday = getMonday(now);
    let d = addDays(monday, di);
    if (next) d = addDays(d, 7);
    else if (toDateString(d) < toDateString(now)) d = addDays(d, 7);
    return d;
  }
  let m = q.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = q.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?$/);
  if (m) {
    const y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : now.getFullYear();
    return new Date(y, Number(m[2]) - 1, Number(m[1]));
  }
  m = q.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*(?:\s+(\d{4}))?$/) || q.match(/^([a-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?$/);
  if (m) {
    const [dayStr, monStr] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    const mi = MONTHS.indexOf(monStr);
    if (mi < 0) return null;
    return new Date(m[3] ? Number(m[3]) : now.getFullYear(), mi, Number(dayStr));
  }
  return null;
}
