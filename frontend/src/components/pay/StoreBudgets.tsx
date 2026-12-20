import { useEffect, useState } from "react";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { useSetBudget } from "../../hooks/useTime";
import { parsePounds } from "../../lib/money";
import type { Location } from "../../types";

function BudgetRow({ store }: { store: Location }) {
  const setBudget = useSetBudget();
  const saved = store.weeklyBudgetPence == null ? "" : (store.weeklyBudgetPence / 100).toFixed(0);
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);
  const pence = value.trim() ? parsePounds(value) : null;
  const changed = value.trim() !== saved;
  return (
    <div className="flex items-end gap-2">
      <Input
        id={`budget-${store.id}`}
        label={store.name}
        inputMode="decimal"
        placeholder="No budget"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        error={value.trim() && pence === null ? "Enter an amount like 2500" : undefined}
        wrapperClassName="flex-1"
      />
      <Button
        variant="secondary"
        disabled={!changed || (!!value.trim() && pence === null)}
        loading={setBudget.isPending}
        onClick={() => setBudget.mutate({ locationId: store.id, pence })}
      >
        Save
      </Button>
    </div>
  );
}

// What each store aims to spend on wages a week; the rota builder shows the cost against it
export function StoreBudgets({ stores }: { stores: Location[] }) {
  if (!stores.length) return null;
  return (
    <section className="border-t border-line-soft pt-4">
      <h3 className="text-sm font-semibold">Weekly wage budget (£)</h3>
      <p className="mb-3 mt-0.5 text-[13px] text-fg-3">The rota builder shows each week's labour cost against it. Leave empty for no budget.</p>
      <div className="flex flex-col gap-3">
        {stores.map((s) => (
          <BudgetRow key={s.id} store={s} />
        ))}
      </div>
    </section>
  );
}
