import { useState } from "react";
import { Layers, Plus, Trash2, Wallet } from "lucide-react";
import { AdminScreen, Item, Section, Tag, Tile, Tiles } from "../../components/admin/Adaptive";
import { PaymentModal, PlanModal } from "../../components/admin/BillingDialogs";
import { useAdminPlans, useDeletePlan } from "../../hooks/useAdminTools";
import type { BillingStatus, BusinessBill, Plan } from "../../api/admin.api";
import { billingLine, billingTag, money, priceText } from "../../lib/billing";
import { confirmAction } from "../../lib/confirm";
import { FEATURES } from "../../lib/features";

// Those to chase first, then by name
const ORDER: BillingStatus[] = ["OVERDUE", "TRIAL_ENDED", "UNPAID", "TRIAL", "PAID", "FREE", "NONE"];

// The plans on sale, who's on what, and who has paid
export function AdminPlansPage() {
  const { data, isLoading } = useAdminPlans();
  const remove = useDeletePlan();
  const [editing, setEditing] = useState<{ plan: Plan | null } | null>(null);
  const [paying, setPaying] = useState<BusinessBill | null>(null);
  const m = data?.money;
  const businesses = [...(m?.businesses ?? [])].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const includes = (p: Plan) => {
    const names = FEATURES.filter((f) => p.features.includes(f.id)).map((f) => f.label);
    return [p.maxPeople ? `Up to ${p.maxPeople} people` : "Any number of people", names.length === FEATURES.length ? "every extra" : names.length ? names.join(", ") : "no extras"].join(" · ");
  };
  return (
    <AdminScreen title="Plans and payments" subtitle="What businesses are on, and who's paid" action={{ label: "New plan", icon: Plus, onSelect: () => setEditing({ plan: null }) }}>
      {m && (
        <Tiles>
          <Tile label="Coming in" value={money(m.monthlyPence)} hint={`a month, from ${m.paying} ${m.paying === 1 ? "business" : "businesses"}`} />
          <Tile label="Received this month" value={money(m.receivedPence)} hint={`${m.payments} ${m.payments === 1 ? "payment" : "payments"}`} />
          <Tile label="On trial" value={m.trials} hint={m.trials ? `${money(m.trialPence)} a month if they stay` : "No trials"} />
          <Tile label="No plan" value={m.noPlan} hint="Not counted above" />
        </Tiles>
      )}
      <Section title="Plans" icon={Layers} loading={isLoading} empty="No plans yet. Add one, then pick it for a business." subtitle="Changing a plan changes it for every business on it.">
        {data?.plans.map((p) => (
          <Item
            key={p.id}
            title={p.name}
            subtitle={includes(p)}
            value={`${priceText(p)} · ${p.businesses} on it`}
            sheetTitle={p.name}
            actions={[
              { label: "Edit", onSelect: () => setEditing({ plan: p }) },
              {
                label: "Delete",
                icon: Trash2,
                danger: true,
                hidden: p.businesses > 0,
                onSelect: () => confirmAction({ title: `Delete the ${p.name} plan?`, body: "No business is on it.", confirmLabel: "Delete" }).then((ok) => ok && remove.mutate(p.id)),
              },
            ]}
          />
        ))}
      </Section>
      <Section title="Businesses" icon={Wallet} loading={isLoading} empty="No businesses yet.">
        {businesses.map((b) => {
          const tag = billingTag(b);
          const pays = b.status !== "NONE" && b.status !== "FREE";
          return (
            <Item
              key={b.id}
              to={`/admin/businesses/${b.id}`}
              state={{ backLabel: "Plans" }}
              title={b.name}
              subtitle={[b.plan && `${b.plan}, ${priceText(b)}`, billingLine(b), b.pausedAt && "paused"].filter(Boolean).join(" · ")}
              value={<Tag tone={tag.tone}>{tag.label}</Tag>}
              actions={pays ? [{ label: "Mark as paid", primary: b.status === "OVERDUE" || b.status === "UNPAID" || b.status === "TRIAL_ENDED", onSelect: () => setPaying(b) }] : []}
            />
          );
        })}
      </Section>
      <PlanModal open={!!editing} plan={editing?.plan ?? null} onClose={() => setEditing(null)} />
      <PaymentModal business={paying} onClose={() => setPaying(null)} />
    </AdminScreen>
  );
}
