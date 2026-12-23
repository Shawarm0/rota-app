import { useState } from "react";
import { useParams } from "react-router-dom";
import { Plus, Store, Tag, Trash2, Users } from "lucide-react";
import { PhonePage, BarButton, Group, Row, PhoneEmpty, PhoneLoading } from "./ui";
import { PhoneSheet } from "./PhoneSheet";
import { useGoBack } from "./nav";
import { Input } from "../components/ui/Input";
import { StoreBudgets } from "../components/pay/StoreBudgets";
import { StoreClockAreas } from "../components/pay/StoreClockAreas";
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
          <Input id="phoneNewStore" label="Name" placeholder={`e.g. High Street`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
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
      <div className="mb-6 flex flex-col gap-5 rounded-card bg-white px-4 py-4 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
        <StoreClockAreas stores={[store]} />
        <StoreBudgets stores={[store]} />
      </div>
      {!lockedHere && (
        <Group>
          <Row icon={Trash2} title={`Delete ${term.store}`} tone="danger" onClick={remove} />
        </Group>
      )}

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
          <Input id="phoneStoreName" label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
      </PhoneSheet>
    </PhonePage>
  );
}
