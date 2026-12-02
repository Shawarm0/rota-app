import { parseDateQuery } from "./dateQuery";

// Every word typed starts a word in the text: "res pas" matches "Reset password"
export function matchesWords(text: string, query: string) {
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const typed = query.toLowerCase().split(/\s+/).filter(Boolean);
  return typed.length > 0 && typed.every((t) => words.some((w) => w.startsWith(t)));
}

// Splits "tom tomorrow" or "14 dec megan" into a date and the rest of the words
export function splitDate(query: string, now = new Date()): { date: Date | null; rest: string } {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { date: null, rest: "" };
  const whole = parseDateQuery(words.join(" "), now);
  if (whole) return { date: whole, rest: "" };
  for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
    const tail = parseDateQuery(words.slice(-n).join(" "), now);
    if (tail) return { date: tail, rest: words.slice(0, -n).join(" ") };
    const head = parseDateQuery(words.slice(0, n).join(" "), now);
    if (head) return { date: head, rest: words.slice(n).join(" ") };
  }
  return { date: null, rest: query.trim() };
}
