import { Card, CardHeader } from "../ui/Card";
import { Select } from "../ui/Select";
import { useLocations } from "../../hooks/useLocations";
import { usePermissions } from "../../hooks/usePermissions";
import { useRotaLength, useSetBusinessRotaLength, useSetStoreRotaLength } from "../../hooks/useRotaLength";
import { WEEK_OPTIONS, weeksLabel } from "../../lib/rotaLength";
import { term } from "../../lib/terms";
import type { Location } from "../../types";

function StoreRow({ store, businessWeeks }: { store: Location; businessWeeks: number }) {
  const save = useSetStoreRotaLength();
  // The choice just made, until the stores reload with it
  const value = save.isPending ? save.variables.rotaWeeks : (store.rotaWeeks ?? null);
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
      <label htmlFor={`rota-length-${store.id}`} className="min-w-0 truncate text-sm font-medium">
        {store.name}
      </label>
      <div className="w-44 flex-shrink-0 sm:w-52">
        <Select
          id={`rota-length-${store.id}`}
          disabled={save.isPending}
          value={value === null ? "" : String(value)}
          onChange={(e) => save.mutate({ id: store.id, rotaWeeks: e.target.value ? Number(e.target.value) : null })}
          options={[{ value: "", label: `Default (${weeksLabel(businessWeeks)})` }, ...WEEK_OPTIONS]}
        />
      </div>
    </div>
  );
}

// How long new rotas are. The owner sets the business's default; whoever runs a store can give it its own.
export function RotaLengthCard({ isOwner }: { isOwner: boolean }) {
  const { data: locations } = useLocations();
  const { canEditStoreId } = usePermissions();
  const { businessWeeks } = useRotaLength();
  const save = useSetBusinessRotaLength();
  const stores = (locations ?? []).filter((l) => canEditStoreId(l.id));
  // With one store the default is all an owner needs, unless its manager has chosen otherwise
  const rows = isOwner && stores.length === 1 && !stores[0].rotaWeeks ? [] : stores;

  return (
    <Card padding={false} id="rotas" className="scroll-mt-20 md:scroll-mt-6">
      <CardHeader title="Rota length" subtitle="How many weeks a new rota covers. Rotas you've already started keep their length." />
      <div className="divide-y divide-line-soft border-t border-line-soft">
        {isOwner && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <label htmlFor="rota-length-business" className="text-sm font-medium">
                Business default
              </label>
              {rows.length > 0 && <p className="text-[13px] text-fg-3">For every {term.store} without its own length</p>}
            </div>
            <div className="w-44 flex-shrink-0 sm:w-52">
              <Select
                id="rota-length-business"
                disabled={save.isPending}
                value={String(save.isPending ? save.variables : businessWeeks)}
                onChange={(e) => save.mutate(Number(e.target.value))}
                options={WEEK_OPTIONS}
              />
            </div>
          </div>
        )}
        {rows.map((s) => (
          <StoreRow key={s.id} store={s} businessWeeks={businessWeeks} />
        ))}
        {!isOwner && locations && !stores.length && <p className="px-4 py-3 text-[13px] text-fg-3 sm:px-5">You don't run {term.aStore} yet, so there's nothing to set.</p>}
      </div>
    </Card>
  );
}
