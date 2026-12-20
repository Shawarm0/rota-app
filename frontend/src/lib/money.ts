// Pounds from pence: "£1,234" for totals, "£11.44" for rates
const whole = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 2 });

export const pounds = (pence: number) => whole.format(pence / 100);
export const poundsExact = (pence: number) => exact.format(pence / 100);

// "11.44" or "£11.44" typed in, to pence; null if it isn't a sum of money
export function parsePounds(text: string): number | null {
  const t = text.replace(/[£,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
