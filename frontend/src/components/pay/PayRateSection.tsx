import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { DateField } from "../ui/DatePicker";
import { Segmented } from "../ui/Segmented";
import { compactFieldClass } from "../ui/styles";
import { useDeleteRate, usePayRates, useSetRate } from "../../hooks/useTime";
import type { PayRateRow, SalaryPeriod } from "../../api/time.api";
import { parsePounds, poundsExact } from "../../lib/money";
import { toDateString } from "../../lib/dateUtils";

const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const PERIOD: Record<SalaryPeriod, string> = { WEEK: "a week", MONTH: "a month", YEAR: "a year" };
// "£12.21 an hour" or "£2,000.00 a month"
const payText = (r: Pick<PayRateRow, "pencePerHour" | "salaryPence" | "salaryPeriod">) =>
  r.salaryPence != null && r.salaryPeriod ? `${poundsExact(r.salaryPence)} ${PERIOD[r.salaryPeriod]}` : `${poundsExact(r.pencePerHour ?? 0)} an hour`;

// An owner's view of someone's pay: hourly, or a salary paid the same whatever hours they work.
// The current pay, changes over time, and new pay from a date.
export function PayRateSection({ userId, firstName }: { userId: string; firstName: string }) {
  const { data } = usePayRates();
  const setRate = useSetRate();
  const deleteRate = useDeleteRate();
  const rates = data?.find((r) => r.userId === userId)?.rates ?? [];
  const today = toDateString(new Date());
  const current = rates.find((r) => r.effectiveFrom.slice(0, 10) <= today);
  const [kind, setKind] = useState<"hourly" | "salary">(current?.salaryPence != null ? "salary" : "hourly");
  const [period, setPeriod] = useState<SalaryPeriod>(current?.salaryPeriod ?? "MONTH");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(() => toDateString(new Date()));
  const pence = parsePounds(amount);
  const salary = kind === "salary";
  const valid = pence !== null && (!salary || pence > 0);

  const placeholder = salary
    ? current?.salaryPence != null && current.salaryPeriod === period
      ? (current.salaryPence / 100).toFixed(2)
      : { WEEK: "e.g. 500", MONTH: "e.g. 2000", YEAR: "e.g. 28000" }[period]
    : current?.pencePerHour != null
      ? (current.pencePerHour / 100).toFixed(2)
      : "e.g. 12.21";

  const save = () =>
    valid &&
    setRate.mutate(
      { userId, pay: salary ? { salaryPence: pence!, salaryPeriod: period } : { pencePerHour: pence! }, effectiveFrom: from },
      { onSuccess: () => setAmount("") },
    );

  return (
    <section className="mt-6 border-t border-line-soft pt-5">
      <h3 className="text-sm font-semibold">Pay</h3>
      <p className="mt-0.5 text-[13px] text-fg-3">
        {current
          ? `${payText(current)} since ${dayText(current.effectiveFrom)}.${current.salaryPence != null ? " Paid the same whatever hours they work." : ""}`
          : `No pay set yet, so ${firstName}'s shifts aren't in labour costs.`}{" "}
        Only owners see this.
      </p>
      <Segmented<"hourly" | "salary">
        label="How they're paid"
        className="mt-3"
        value={kind}
        onChange={(k) => {
          setKind(k);
          setAmount("");
        }}
        options={[
          { value: "hourly", label: "Hourly" },
          { value: "salary", label: "Salary" },
        ]}
      />
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Input
          id={`rate-${userId}`}
          label={salary ? "Salary (£)" : "Hourly rate (£)"}
          inputMode="decimal"
          placeholder={placeholder}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={amount && !valid ? `Enter an amount like ${salary ? "2000" : "12.21"}` : undefined}
          wrapperClassName="w-[150px]"
        />
        {salary && (
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-fg-2">Per</span>
            <select
              aria-label="Salary per"
              value={period}
              onChange={(e) => setPeriod(e.target.value as SalaryPeriod)}
              className={`${compactFieldClass} h-[38px] w-[110px] cursor-pointer`}
            >
              <option value="WEEK">Week</option>
              <option value="MONTH">Month</option>
              <option value="YEAR">Year</option>
            </select>
          </label>
        )}
        <DateField label="From" value={from} onChange={setFrom} wrapperClassName="w-[170px]" />
        <Button type="button" variant="secondary" disabled={!valid || !from} loading={setRate.isPending} onClick={save}>
          {current ? "Change pay" : "Set pay"}
        </Button>
      </div>
      {salary && (
        <p className="mt-2 text-[12px] text-fg-3">
          Payroll pays the salary for each period whatever hours they work: a full week or calendar month comes to exactly the salary, and part of
          one is shared out by day. Their shifts still count towards hours.
        </p>
      )}
      {rates.length > 0 && (
        <ul className="mt-3 divide-y divide-line-soft rounded-control border border-line-soft">
          {rates.map((r) => (
            <li key={r.id} className="tnum flex items-center justify-between px-3 py-2 text-[13px]">
              <span>
                {payText(r)} from {dayText(r.effectiveFrom)}
                {r === current && <span className="text-fg-3"> · current</span>}
                {r.effectiveFrom.slice(0, 10) > today && <span className="text-fg-3"> · upcoming</span>}
              </span>
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${payText(r)} from ${dayText(r.effectiveFrom)}`} onClick={() => deleteRate.mutate(r.id)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
