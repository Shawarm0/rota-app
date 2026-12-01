// The hours to show: from just before the first shift to just after the last (and the current time, if
// it's close by), on whole hours, at least six hours wide. Nothing is cut off and nothing scrolls.
export function fitHours(bars: { start: number; end: number }[], now?: number | null) {
  if (!bars.length) return { lo: 8, hi: 18 };
  let lo = Math.min(...bars.map((b) => b.start));
  let hi = Math.max(...bars.map((b) => b.end));
  if (now != null && now >= lo - 1.5 && now <= hi + 1.5) {
    lo = Math.min(lo, now);
    hi = Math.max(hi, now);
  }
  lo = Math.max(0, Math.floor(lo - 0.5));
  hi = Math.ceil(hi + 0.5);
  if (hi - lo < 6) {
    const extra = 6 - (hi - lo);
    lo = Math.max(0, lo - Math.floor(extra / 2));
    hi = lo + 6;
  }
  return { lo, hi };
}
