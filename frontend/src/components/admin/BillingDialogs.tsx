import { useEffect, useState } from "react";
import { Button } from "../ui/Button";
import { DateField } from "../ui/DatePicker";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";
import { FeatureSwitches } from "./FeatureSwitches";
import { useAddPayment, useAdminPlans, useSavePlan, useSetBusinessPlan } from "../../hooks/useAdminTools";
import type { AdminBusiness, Plan } from "../../api/admin.api";
import { footerClass } from "../../lib/adminFormat";
import { dayOf, priceText } from "../../lib/billing";
import { addDays, toDateString } from "../../lib/dateUtils";
import { FEATURES } from "../../lib/features";
import { parsePounds } from "../../lib/money";

const inPounds = (pence: number) => (pence % 100 ? (pence / 100).toFixed(2) : String(pence / 100));

// A plan's name, price, size and extras
export function PlanModal({ plan, open, onClose }: { plan: Plan | null; open: boolean; onClose: () => void }) {
  const save = useSavePlan();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [per, setPer] = useState<"month" | "year">("month");
  const [people, setPeople] = useState("");
  const [features, setFeatures] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    setName(plan?.name ?? "");
    setPrice(plan ? inPounds(plan.pricePence) : "");
    setPer(plan?.yearly ? "year" : "month");
    setPeople(plan?.maxPeople ? String(plan.maxPeople) : "");
    setFeatures(plan?.features ?? []);
  }, [open, plan]);
  const pence = price.trim() ? parsePounds(price) : 0;
  const most = people.trim() ? (/^\d+$/.test(people.trim()) && Number(people) > 0 ? Number(people) : NaN) : null;
  const ready = !!name.trim() && pence !== null && !Number.isNaN(most);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={plan ? `Edit ${plan.name}` : "New plan"}
      description={plan?.businesses ? `Its ${plan.businesses === 1 ? "business gets" : `${plan.businesses} businesses get`} the changes straight away` : "Something a business can be on"}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="plan-form" disabled={!ready} loading={save.isPending}>{plan ? "Save" : "Add plan"}</Button>
        </div>
      }
    >
      <form
        id="plan-form"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) save.mutate({ id: plan?.id, name: name.trim(), pricePence: pence!, yearly: per === "year", features, maxPeople: most }, { onSuccess: onClose });
        }}
      >
        <Input id="planName" label="Name" maxLength={40} autoComplete="off" placeholder="e.g. Basic" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 items-end gap-3">
          <Input id="planPrice" label="Price (£)" inputMode="decimal" autoComplete="off" placeholder="0" value={price} onChange={(e) => setPrice(e.target.value)} />
          <Segmented<"month" | "year"> label="Paid every" className="flex w-full" value={per} onChange={setPer} options={[{ value: "month", label: "A month" }, { value: "year", label: "A year" }]} />
        </div>
        {pence === null && <p className="-mt-2 text-[13px] text-bad">Enter an amount like 20 or 12.50</p>}
        <div>
          <Input id="planPeople" label="Most people it covers" inputMode="numeric" autoComplete="off" placeholder="No limit" value={people} onChange={(e) => setPeople(e.target.value)} error={Number.isNaN(most) ? "Enter a whole number, or leave it empty" : undefined} />
          <p className="mt-1.5 text-[13px] text-fg-3">Everyone who can sign in counts, owners too. At the limit they can't add more.</p>
        </div>
        <section>
          <h3 className="text-[13px] font-medium text-fg-2">What's in it</h3>
          <p className="mb-1 text-[13px] text-fg-3">Rotas, staff, holidays and cover always come with Rota.</p>
          <FeatureSwitches value={features} onChange={setFeatures} />
        </section>
      </form>
    </Modal>
  );
}

const NAMES = new Map(FEATURES.map((f) => [f.id as string, f.label]));

// Which plan a business is on, a price of its own, and a trial
export function BusinessPlanModal({ business, onClose }: { business: AdminBusiness | null; onClose: () => void }) {
  const { data } = useAdminPlans();
  const save = useSetBusinessPlan();
  const [planId, setPlanId] = useState("");
  const [price, setPrice] = useState("");
  const [trial, setTrial] = useState(false);
  const [ends, setEnds] = useState("");
  const [closes, setCloses] = useState(false);
  const b = business?.billing;
  useEffect(() => {
    if (!b) return;
    setPlanId(b.plan?.id ?? "");
    setPrice(b.customPricePence !== null ? inPounds(b.customPricePence) : "");
    setTrial(!!b.trialEndsOn);
    setEnds(b.trialEndsOn ? dayOf(b.trialEndsOn) : "");
    setCloses(b.closeAfterTrial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, !!business]);
  const plan = data?.plans.find((p) => p.id === planId);
  const pence = price.trim() ? parsePounds(price) : null;
  const badPrice = !!price.trim() && pence === null;
  const ready = !badPrice && (!trial || !planId || !!ends);
  // Moving on to a plan for the first time starts from what it includes
  const losing = plan && business ? business.features.filter((f) => !plan.features.includes(f) && (!b?.plan || b.plan.features.includes(f))).map((f) => NAMES.get(f) ?? f) : [];
  const over = plan?.maxPeople && business ? business.people.filter((p) => p.active).length - plan.maxPeople : 0;
  return (
    <Modal
      open={!!business}
      onClose={onClose}
      title={`Plan for ${business?.name ?? ""}`}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!ready}
            loading={save.isPending}
            onClick={() =>
              business &&
              save.mutate({ businessId: business.id, planId: planId || null, customPricePence: planId ? pence : null, trialEndsOn: planId && trial ? ends : null, closeAfterTrial: trial && closes }, { onSuccess: onClose })
            }
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Select id="businessPlan" label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)} options={[{ value: "", label: "No plan" }, ...(data?.plans ?? []).map((p) => ({ value: p.id, label: `${p.name} · ${priceText(p)}` }))]} />
        {data && !data.plans.length && <p className="-mt-2 text-[13px] text-fg-3">There are no plans yet. Add them under Plans and payments.</p>}
        {!planId && b?.plan && <p className="-mt-2 text-[13px] text-fg-3">They keep the extras they have now, and you set them by hand.</p>}
        {losing.length > 0 && <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn-ink">{`${plan!.name} doesn't include ${new Intl.ListFormat("en-GB").format(losing)}, which they have now. Nothing is deleted, and you can add extras back afterwards.`}</p>}
        {over > 0 && <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn-ink">{`They have ${over} more ${over === 1 ? "person" : "people"} than ${plan!.name} covers. Everyone stays, but they can't add anyone.`}</p>}
        {plan && (
          <>
            <Input id="customPrice" label="Their own price (£, optional)" inputMode="decimal" autoComplete="off" placeholder={`${inPounds(plan.pricePence)} a ${plan.yearly ? "year" : "month"}, like everyone`} value={price} onChange={(e) => setPrice(e.target.value)} error={badPrice ? "Enter an amount like 20 or 12.50" : undefined} />
            <Switch
              checked={trial}
              onChange={(on) => {
                setTrial(on);
                if (on && !ends) setEnds(toDateString(addDays(new Date(), 14)));
              }}
              label="On a trial"
              description="Free until the day it ends"
            />
            {trial && (
              <>
                <div>
                  <DateField id="trialEnds" label="Last day" value={ends} onChange={setEnds} />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[7, 14, 30].map((n) => (
                      <button key={n} type="button" onClick={() => setEnds(toDateString(addDays(new Date(), n)))} className="rounded-full border border-line-strong px-3 py-1 text-[13px] font-medium text-fg-2 hover:bg-canvas">
                        {n} days from now
                      </button>
                    ))}
                  </div>
                </div>
                <Switch checked={closes} onChange={setCloses} label="Close it afterwards if they haven't paid" description="No one there can sign in until you mark a payment or move the date. The owner sees a reminder for the last week." />
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

// Money that's come in. It says what day it covers them up to.
export function PaymentModal({ business, onClose }: { business: { id: string; name: string; pricePence: number; nextPaidUntil: string | null } | null; onClose: () => void }) {
  const add = useAddPayment();
  const today = toDateString(new Date());
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!business) return;
    setAmount(business.pricePence ? inPounds(business.pricePence) : "");
    setPaidOn(toDateString(new Date()));
    setUntil(business.nextPaidUntil ? dayOf(business.nextPaidUntil) : "");
    setNote("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, !!business]);
  const pence = parsePounds(amount);
  return (
    <Modal
      open={!!business}
      onClose={onClose}
      title={`Payment from ${business?.name ?? ""}`}
      description="Keeps your records straight. It doesn't take any money."
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="payment-form" disabled={!pence || !until || !paidOn} loading={add.isPending}>Mark as paid</Button>
        </div>
      }
    >
      <form
        id="payment-form"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (business && pence) add.mutate({ businessId: business.id, amountPence: pence, paidOn, paidUntil: until, note: note.trim() || undefined }, { onSuccess: onClose });
        }}
      >
        <Input id="payAmount" label="Amount (£)" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} error={amount.trim() && !pence ? "Enter an amount like 20 or 12.50" : undefined} />
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField id="payOn" label="Paid on" value={paidOn} max={today} onChange={setPaidOn} />
          <DateField id="payUntil" label="Covers them until" value={until} onChange={setUntil} />
        </div>
        <Input id="payNote" label="Note (optional)" maxLength={200} autoComplete="off" placeholder="e.g. Bank transfer" value={note} onChange={(e) => setNote(e.target.value)} />
      </form>
    </Modal>
  );
}
