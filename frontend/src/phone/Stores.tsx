import { useState } from "react";
import { useParams } from "react-router-dom";
import { MapPin, PoundSterling, Plus, Store, Tag, Trash2, Users } from "lucide-react";
import { PhonePage, BarButton, FieldRow, Group, Row, PhoneEmpty, PhoneLoading } from "./ui";
import { PhoneSheet } from "./PhoneSheet";
import { useGoBack } from "./nav";
import { ClockAreaModal } from "../components/pay/StoreClockAreas";
import { useSetBudget } from "../hooks/useTime";
import { parsePounds } from "../lib/money";
import { CategoriesCard } from "../pages/manager/StoresPage";
import { confirmAction } from "../lib/confirm";
import { useTabStores } from "../hooks/useTabStores";
import { usePermissions } from "../hooks/usePermissions";
import { useLocations, useCreateLocation, useDeleteLocation, useUpdateLocation } from "../hooks/useLocations";
import { term } from "../lib/terms";

// Stores as a list (owners), each opening its own page; categories on a page of their own
export function PhoneStores() {
  const { isOwner, canSeeCategoryNames } = usePermissions();
  const { allowsId, lockedHere } = useTabStores();
  const { data: locations, isLoading } = useLocations();
  const createLocation = useCreateLocation();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const close = () => {
    setAdding(false);
    setName("");
  };

  if (!isOwner) {
    return (
      <PhonePage title="Categories" subtitle="Group your staff, e.g. by role, so rotas are easy to read">
        {canSeeCategoryNames ? (
          <div className="[&>div]:border-0 [&>div]:shadow-none">
            <CategoriesCard locations={locations ?? []} />
          </div>
        ) : (
          <p className="px-1 text-[15px] text-fg-3">Only owners and managers can change these.</p>
        )}
      </PhonePage>
    );
  }

  const shown = (locations ?? []).filter((l) => !lockedHere || l.id === lockedHere);
  return (
    <PhonePage
      title={term.Stores}
      subtitle={`Where staff clock in, wage budgets and staff categories`}
      right={
        !lockedHere && (
          <BarButton label={`Add ${term.aStore}`} onClick={() => setAdding(true)}>
            <Plus />
          </BarButton>
        )
      }
    >
      {isLoading ? (
        <PhoneLoading rows={3} />
      ) : !shown.length ? (
        <PhoneEmpty icon={Store} title={`No ${term.stores} yet`}>
          Tap + to add one.
        </PhoneEmpty>
      ) : (
        <Group header={`${shown.length} ${shown.length === 1 ? term.store : term.stores}`}>
          {shown.map((l) => (
            <Row
              key={l.id}
              icon={Store}
              to={`/manager/stores/${l.id}`}
              title={l.name}
              subtitle={!allowsId(l.id) ? "Open in another tab, change it there" : `${l._count?.users || 0} ${l._count?.users === 1 ? "employee" : "employees"}`}
              disabled={!allowsId(l.id)}
            />
          ))}
        </Group>
      )}
      {canSeeCategoryNames && (
        <Group>
          <Row icon={Tag} to="/manager/stores/categories" title="Staff categories" />
        </Group>
      )}
      <Group footer={`What you call your ${term.stores}, and whether staff work across them, is in Settings.`}>
        <Row icon={Users} to="/manager/employees" title="People" />
      </Group>

      <PhoneSheet
        open={adding}
        onClose={close}
        title={`New ${term.store}`}
        dirty={!!name}
        right={
          <BarButton strong disabled={!name.trim() || createLocation.isPending} onClick={() => createLocation.mutate(name.trim(), { onSuccess: close })}>
            Add
          </BarButton>
        }
      >
        <div className="pt-2">
          <Group>
            <FieldRow label="Name" value={name} onChange={setName} placeholder="e.g. High Street" maxLength={100} autoFocus />
          </Group>
        </div>
      </PhoneSheet>
    </PhonePage>
  );
}

// One store: its name, where staff clock in, its wage budget, and deleting it
export function PhoneStore() {
  const { id } = useParams();
  // Back to the list, or to it when the page was opened from a link
  const goBack = useGoBack("/manager/stores");
  const { isOwner } = usePermissions();
  const { allowsId, lockedHere } = useTabStores();
  const { data: locations, isLoading } = useLocations();
  const updateLocation = useUpdateLocation();
  const deleteLocation = useDeleteLocation();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState("");
  const [placing, setPlacing] = useState(false);
  const [budgeting, setBudgeting] = useState(false);
  const [budget, setBudget] = useState("");
  const saveBudget = useSetBudget();
  const back = { to: "/manager/stores", label: term.Stores };

  if (id === "categories") {
    return (
      <PhonePage title="Staff categories" large={false} back={back}>
        <div className="[&>div]:border-0 [&>div]:shadow-none">
          <CategoriesCard locations={locations ?? []} />
        </div>
      </PhonePage>
    );
  }

  const store = locations?.find((l) => l.id === id);
  if (!store || !isOwner || !allowsId(store.id)) {
    return (
      <PhonePage title={term.Store} large={false} back={back}>
        {isLoading ? (
          <PhoneLoading rows={3} />
        ) : (
          <PhoneEmpty icon={Store} title={`${term.Store} not found`}>
            {store ? "It's open in another tab: change it there." : "It may have been deleted."}
          </PhoneEmpty>
        )}
      </PhonePage>
    );
  }

  const remove = async () => {
    const n = store._count?.users || 0;
    const ok = await confirmAction({
      title: `Delete ${store.name}?`,
      body: n
        ? `${n} ${n === 1 ? "person is" : "people are"} based there and will have no home ${term.store}. Its rotas stay, without ${term.aStore}.`
        : `Its rotas stay, without ${term.aStore}.`,
      confirmLabel: `Delete ${term.store}`,
    });
    if (!ok) return;
    deleteLocation.mutate(store.id);
    goBack();
  };

  return (
    <PhonePage title={store.name} large={false} back={back}>
      <Group>
        <Row
          title="Name"
          value={store.name}
          onClick={() => {
            setName(store.name);
            setRenaming(true);
          }}
          chevron
        />
        <Row title="Employees" value={String(store._count?.users || 0)} />
      </Group>
      <Group footer="Staff can only clock in when they're there. The rota builder shows each week's labour cost against the budget.">
        <Row
          icon={MapPin}
          title="Clock-in location"
          value={store.latitude != null && store.longitude != null ? `Within ${store.clockRadiusMeters ?? 100} m` : "Anywhere"}
          onClick={() => setPlacing(true)}
          chevron
        />
        <Row
          icon={PoundSterling}
          title="Weekly wage budget"
          value={store.weeklyBudgetPence == null ? "None" : `£${(store.weeklyBudgetPence / 100).toLocaleString("en-GB")}`}
          onClick={() => {
            setBudget(store.weeklyBudgetPence == null ? "" : String(store.weeklyBudgetPence / 100));
            setBudgeting(true);
          }}
          chevron
        />
      </Group>
      {!lockedHere && (
        <Group>
          <Row icon={Trash2} title={`Delete ${term.store}`} tone="danger" onClick={remove} />
        </Group>
      )}

      <ClockAreaModal store={placing ? store : null} onClose={() => setPlacing(false)} />
      <PhoneSheet
        open={budgeting}
        onClose={() => setBudgeting(false)}
        title="Weekly wage budget"
        dirty={budget !== (store.weeklyBudgetPence == null ? "" : String(store.weeklyBudgetPence / 100))}
        right={
          <BarButton
            strong
            disabled={(!!budget.trim() && parsePounds(budget) === null) || saveBudget.isPending}
            onClick={() => saveBudget.mutate({ locationId: store.id, pence: budget.trim() ? parsePounds(budget) : null }, { onSuccess: () => setBudgeting(false) })}
          >
            Save
          </BarButton>
        }
      >
        <div className="pt-2">
          <Group footer={budget.trim() && parsePounds(budget) === null ? <span className="text-bad">Enter an amount like 2500</span> : "What the store aims to spend on wages a week. Leave empty for no budget."}>
            <label className="flex min-h-[50px] items-center gap-1 px-4">
              <span className="text-[16px] text-fg-3">£</span>
              <input
                inputMode="decimal"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="No budget"
                autoFocus
                aria-label="Weekly wage budget in pounds"
                className="tnum h-[50px] min-w-0 flex-1 bg-transparent text-[16px] text-fg outline-none placeholder:text-fg-3/80"
              />
            </label>
          </Group>
        </div>
      </PhoneSheet>
      <PhoneSheet
        open={renaming}
        onClose={() => setRenaming(false)}
        title="Rename"
        dirty={name !== store.name}
        right={
          <BarButton
            strong
            disabled={!name.trim() || name.trim() === store.name}
            onClick={() => updateLocation.mutate({ id: store.id, name: name.trim() }, { onSuccess: () => setRenaming(false) })}
          >
            Save
          </BarButton>
        }
      >
        <div className="pt-2">
          <Group>
            <FieldRow label="Name" value={name} onChange={setName} maxLength={100} autoFocus />
          </Group>
        </div>
      </PhoneSheet>
    </PhonePage>
  );
}
