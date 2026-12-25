import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Menu } from "../../components/ui/Menu";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { compactFieldClass } from "../../components/ui/styles";
import {
  ActivityModal,
  AddOwnerModal,
  DeleteBusinessModal,
  OwnerFields,
  RenameBusinessModal,
  type OwnerForm,
} from "../../components/admin/AdminDialogs";
import { FeatureSwitches } from "../../components/admin/FeatureSwitches";
import { FEATURES } from "../../lib/features";
import { Select } from "../../components/ui/Select";
import { useAdminPlans } from "../../hooks/useAdminTools";
import { billingLine, billingTag, priceText } from "../../lib/billing";
import { addDays, toDateString } from "../../lib/dateUtils";
import { footerClass, whenText } from "../../lib/adminFormat";
import { useBusinesses, useCreateBusiness } from "../../hooks/useBusinesses";
import { usePauseBusiness } from "../../components/admin/usePauseBusiness";
import { Badge } from "../../components/ui/Badge";
import { useSignInAs } from "../../hooks/useAdmin";
import type { BusinessSummary } from "../../api/business.api";
import { Plus, MapPin, UserPlus, History, Pencil, Trash2, LogIn, Search, ArrowRight } from "lucide-react";
import { term } from "../../lib/terms";
import type { MenuItem } from "../../components/ui/Menu";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminBusinesses } from "../../phone/Admin";

export function AdminBusinessesPage() {
  const isDesktop = useIsDesktop();
  const { data: businesses, isLoading } = useBusinesses();
  const createBusiness = useCreateBusiness();
  const signInAs = useSignInAs();
  const pause = usePauseBusiness();
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [ownerFor, setOwnerFor] = useState<BusinessSummary | null>(null);
  const [activityFor, setActivityFor] = useState<BusinessSummary | null>(null);
  const [renaming, setRenaming] = useState<BusinessSummary | null>(null);
  const [deleting, setDeleting] = useState<BusinessSummary | null>(null);
  const businessForm = useForm<OwnerForm>();
  // A new business starts on the basics; extras are switched on here
  const [features, setFeatures] = useState<string[]>([]);
  const allOn = features.length === FEATURES.length;
  const { data: planData } = useAdminPlans();
  const [planId, setPlanId] = useState("");
  const [trialDays, setTrialDays] = useState("0");

  const shown = (businesses ?? []).filter((b) =>
    `${b.name} ${b.users.map((o) => `${o.firstName} ${o.lastName} ${o.email}`).join(" ")} ${b.locations.map((l) => l.name).join(" ")}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  // What "…" offers for a business, on desktop and phone alike
  const itemsFor = (b: BusinessSummary): MenuItem[] => {
    const owner = b.users.find((o) => o.active);
    return [
      { label: "Open as the owner", icon: LogIn, onSelect: () => owner && signInAs.mutate(owner.id), hidden: !owner },
      { label: "Add owner", icon: UserPlus, onSelect: () => setOwnerFor(b) },
      { label: "Activity", icon: History, onSelect: () => setActivityFor(b) },
      { label: "Rename", icon: Pencil, onSelect: () => setRenaming(b) },
      pause.item(b),
      { label: "Delete business", icon: Trash2, onSelect: () => setDeleting(b), danger: true },
    ];
  };

  return (
    <>
      {isDesktop ? (
      <>
      <TopBar
        title="Businesses"
        subtitle={businesses ? `${businesses.length} ${businesses.length === 1 ? "business" : "businesses"}` : undefined}
        actions={
          <Button onClick={() => setShowNew(true)}>
            <Plus className="h-4 w-4" /> New business
          </Button>
        }
      />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {(businesses?.length ?? 0) > 3 && (
          <div className="relative max-w-[320px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
            <input
              type="search"
              aria-label="Search businesses"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search by business, owner or ${term.store}`}
              className={`${compactFieldClass} w-full pl-8`}
            />
          </div>
        )}
        <Card padding={false} className="overflow-hidden">
          {isLoading ? (
            <ListSkeleton rows={3} />
          ) : !shown.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">{businesses?.length ? "No businesses match." : "No businesses yet."}</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {shown.map((b) => {
                return (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-iris-soft text-sm font-semibold text-iris-ink">
                        {b.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <Link to={`/admin/businesses/${b.id}`} className="text-[15px] font-semibold hover:underline">
                          {b.name}
                        </Link>
                        {b.pausedAt && <Badge variant="yellow" className="ml-2">Paused</Badge>}
                        {b.plan && (
                          <span title={billingLine({ status: b.billing, trialEndsOn: b.trialEndsOn, paidUntil: b.paidUntil })} className="ml-2 text-[13px] text-fg-3">
                            {b.plan}, {billingTag({ status: b.billing }).label.toLowerCase()}
                          </span>
                        )}
                        <p className="text-[13px] text-fg-3">
                          Owner: {b.users.length ? b.users.map((o) => `${o.firstName} ${o.lastName}`).join(", ") : "none"}
                          {" · "}
                          {b._count.users} {b._count.users === 1 ? "person" : "people"}
                          {b.disabledCount > 0 && ` (${b.disabledCount} deactivated)`}
                          {" · "}
                          {b.lastActiveAt ? `Last used ${whenText(b.lastActiveAt)}` : "No one signed in"}
                        </p>
                        {b.locations.length > 0 && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-3">
                            <MapPin className="h-3 w-3" />
                            {b.locations.map((l) => l.name).join(", ")}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        to={`/admin/businesses/${b.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-white px-3 text-sm font-medium hover:bg-canvas"
                      >
                        Manage <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <Menu label={`Options for ${b.name}`} items={itemsFor(b)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
      </>
      ) : (
        <PhoneAdminBusinesses businesses={businesses} loading={isLoading} onNew={() => setShowNew(true)} itemsFor={itemsFor} />
      )}

      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        dirty={businessForm.formState.isDirty || features.length > 0 || !!planId}
        title="New business"
        description={`The owner can then add ${term.stores}, ${term.store} managers and staff`}
        footer={
          <div className={footerClass}>
            <Button variant="secondary" type="button" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button type="submit" form="admin-new-business" loading={createBusiness.isPending}>Create</Button>
          </div>
        }
      >
        <form
          id="admin-new-business"
          className="flex flex-col gap-4"
          onSubmit={businessForm.handleSubmit(({ name, ...owner }) =>
            createBusiness.mutate(
              { name: name ?? "", owner, features, planId: planId || null, trialEndsOn: planId && trialDays !== "0" ? toDateString(addDays(new Date(), Number(trialDays))) : null },
              { onSuccess: () => { setShowNew(false); businessForm.reset(); setFeatures([]); setPlanId(""); setTrialDays("0"); } },
            ),
          )}
        >
          <Input id="businessName" label="Business name" {...businessForm.register("name", { required: true })} />
          <p className="-mb-2 text-[13px] font-medium text-fg-2">Owner</p>
          <OwnerFields register={businessForm.register} />
          {!!planData?.plans.length && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Select id="newBusinessPlan" label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)} options={[{ value: "", label: "No plan" }, ...planData.plans.map((p) => ({ value: p.id, label: `${p.name} · ${priceText(p)}` }))]} />
              {planId && (
                <Select id="newBusinessTrial" label="Free trial" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} options={[{ value: "0", label: "No trial" }, ...[7, 14, 30].map((n) => ({ value: String(n), label: `${n} days` }))]} />
              )}
            </div>
          )}
          {!planId && <section>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-[13px] font-medium text-fg-2">Extras on their plan</h3>
              <button type="button" onClick={() => setFeatures(allOn ? [] : FEATURES.map((f) => f.id))} className="-mr-1 rounded-lg px-1.5 py-1 text-[13px] font-medium text-iris hover:bg-iris-soft">
                {allOn ? "Turn all off" : "Turn all on"}
              </button>
            </div>
            <p className="mb-1 text-[13px] text-fg-3">Rotas, staff, holidays and cover always come with Rota. You can change these later.</p>
            <FeatureSwitches value={features} onChange={setFeatures} />
          </section>}
        </form>
      </Modal>

      <AddOwnerModal business={ownerFor} onClose={() => setOwnerFor(null)} />

      <ActivityModal businessId={activityFor?.id ?? null} businessName={activityFor?.name ?? ""} onClose={() => setActivityFor(null)} />
      <RenameBusinessModal business={renaming} onClose={() => setRenaming(null)} />
      <DeleteBusinessModal business={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
