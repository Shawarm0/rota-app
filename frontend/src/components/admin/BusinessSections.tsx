import { useState } from "react";
import { Check, ListChecks, Trash2, Wallet } from "lucide-react";
import clsx from "clsx";
import { Block, Item, Section, Tag } from "./Adaptive";
import { BusinessPlanModal, PaymentModal } from "./BillingDialogs";
import { useDeletePayment } from "../../hooks/useAdminTools";
import type { AdminBusiness } from "../../api/admin.api";
import { SETUP, billingLine, billingTag, dateText, money, priceText } from "../../lib/billing";
import { confirmAction } from "../../lib/confirm";

// How far a business has got with setting up; gone once it's all done
export function SetupSection({ b }: { b: AdminBusiness }) {
  const steps = b.setup;
  if (!steps) return null;
  const done = SETUP.filter((s) => steps[s.id]).length;
  if (done === SETUP.length) return null;
  const next = SETUP.find((s) => !steps[s.id])!;
  return (
    <Section title={`Getting set up · ${done} of ${SETUP.length}`} icon={ListChecks} subtitle={`Waiting for ${next.next}`}>
      <Block>
        <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 md:grid-cols-3">
          {SETUP.map((s) => (
            <li key={s.id} className={clsx("flex items-center gap-2.5 text-[15px] md:text-sm", steps[s.id] ? "text-fg" : "text-fg-3")}>
              <span className={clsx("flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full", steps[s.id] ? "bg-ok text-white" : "border-[1.5px] border-line-strong")}>
                {steps[s.id] && <Check className="h-3 w-3" strokeWidth={3.5} />}
              </span>
              {s.label}
              <span className="sr-only">{steps[s.id] ? "done" : "not yet"}</span>
            </li>
          ))}
        </ul>
      </Block>
    </Section>
  );
}

// Its plan, and what it's paid
export function BillingSection({ b }: { b: AdminBusiness }) {
  const [planning, setPlanning] = useState(false);
  const [paying, setPaying] = useState(false);
  const remove = useDeletePayment();
  const bill = b.billing;
  const tag = billingTag(bill);
  const people = b.people.filter((p) => p.active).length;
  const pays = bill.status !== "NONE" && bill.status !== "FREE";
  return (
    <>
      <Section title="Plan and payments" icon={Wallet}>
        <Item
          title={bill.plan ? `${bill.plan.name} · ${priceText(bill)}` : "No plan"}
          subtitle={[billingLine(bill), bill.closeAfterTrial && bill.status === "TRIAL" && "closes if they haven't paid", bill.plan?.maxPeople && `${people} of ${bill.plan.maxPeople} people`].filter(Boolean).join(" · ")}
          value={bill.plan && <Tag tone={tag.tone}>{tag.label}</Tag>}
          sheetTitle={b.name}
          actions={[
            { label: bill.plan ? "Change plan or trial" : "Pick a plan", primary: !bill.plan, onSelect: () => setPlanning(true) },
            { label: "Mark as paid", primary: true, hidden: !pays, onSelect: () => setPaying(true) },
          ]}
        />
        {bill.payments.map((p, i) => (
          <Item
            key={p.id}
            title={`${money(p.amountPence)} on ${dateText(p.paidOn)}`}
            subtitle={[`Covers until ${dateText(p.paidUntil)}`, p.note].filter(Boolean).join(" · ")}
            // Newest first, and only the newest can be undone
            actions={
              i === 0
                ? [
                    {
                      label: "Remove",
                      icon: Trash2,
                      danger: true,
                      onSelect: () => confirmAction({ title: "Remove this payment?", body: `${money(p.amountPence)} from ${b.name}. Their paid-until date goes back to what it was.`, confirmLabel: "Remove" }).then((ok) => ok && remove.mutate(p.id)),
                    },
                  ]
                : []
            }
          />
        ))}
      </Section>
      <BusinessPlanModal business={planning ? b : null} onClose={() => setPlanning(false)} />
      <PaymentModal business={paying ? { id: b.id, name: b.name, pricePence: bill.pricePence, nextPaidUntil: bill.nextPaidUntil } : null} onClose={() => setPaying(false)} />
    </>
  );
}
