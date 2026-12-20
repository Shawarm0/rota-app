import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { DateField } from "../ui/DatePicker";
import { useDeleteRate, usePayRates, useSetRate } from "../../hooks/useTime";
import { parsePounds, poundsExact } from "../../lib/money";
import { toDateString } from "../../lib/dateUtils";

const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// An owner's view of someone's hourly pay: the current rate, changes over time, and a new rate from a date
export function PayRateSection({ userId, firstName }: { userId: string; firstName: string }) {
  const { data } = usePayRates();
  const setRate = useSetRate();
  const deleteRate = useDeleteRate();
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(() => toDateString(new Date()));
  const rates = data?.find((r) => r.userId === userId)?.rates ?? [];
  const today = toDateString(new Date());
  const current = rates.find((r) => r.effectiveFrom.slice(0, 10) <= today);
  const pence = parsePounds(amount);

  return (
    <section className="mt-6 border-t border-line-soft pt-5">
      <h3 className="text-sm font-semibold">Pay</h3>
      <p className="mt-0.5 text-[13px] text-fg-3">
        {current ? `${poundsExact(current.pencePerHour)} an hour since ${dayText(current.effectiveFrom)}` : `No hourly rate yet, so ${firstName}'s shifts aren't in labour costs.`} Only owners see this.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Input
          id={`rate-${userId}`}
          label="Hourly rate (£)"
          inputMode="decimal"
          placeholder={current ? (current.pencePerHour / 100).toFixed(2) : "e.g. 12.21"}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={amount && pence === null ? "Enter an amount like 12.21" : undefined}
          wrapperClassName="w-[150px]"
        />
        <DateField label="From" value={from} onChange={setFrom} wrapperClassName="w-[170px]" />
        <Button
          type="button"
          variant="secondary"
          disabled={pence === null || !from}
          loading={setRate.isPending}
          onClick={() => pence !== null && setRate.mutate({ userId, pencePerHour: pence, effectiveFrom: from }, { onSuccess: () => setAmount("") })}
        >
          {current ? "Change pay" : "Set pay"}
        </Button>
      </div>
      {rates.length > 0 && (
        <ul className="mt-3 divide-y divide-line-soft rounded-control border border-line-soft">
          {rates.map((r) => (
            <li key={r.id} className="tnum flex items-center justify-between px-3 py-2 text-[13px]">
              <span>
                {poundsExact(r.pencePerHour)} from {dayText(r.effectiveFrom)}
                {r === current && <span className="text-fg-3"> · current</span>}
                {r.effectiveFrom.slice(0, 10) > today && <span className="text-fg-3"> · upcoming</span>}
              </span>
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${poundsExact(r.pencePerHour)} from ${dayText(r.effectiveFrom)}`} onClick={() => deleteRate.mutate(r.id)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
