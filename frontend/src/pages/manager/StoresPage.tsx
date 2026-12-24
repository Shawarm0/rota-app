import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { CardSkeleton } from "../../components/ui/Skeleton";
import { StoreBudgets } from "../../components/pay/StoreBudgets";
import { StoreClockAreas } from "../../components/pay/StoreClockAreas";
import { confirmAction } from "../../lib/confirm";
import { useTabStores } from "../../hooks/useTabStores";
import { useFeatures } from "../../hooks/useFeatures";
import { usePermissions } from "../../hooks/usePermissions";
import { useLocations, useCreateLocation, useDeleteLocation, useUpdateLocation } from "../../hooks/useLocations";
import type { Location } from "../../types";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneStores } from "../../phone/Stores";

// The business's stores, for owners
function StoresPageDesktop() {
  const { has } = useFeatures();
  const { lockedHere } = useTabStores();
  const { data: locations, isLoading } = useLocations();
  const store = lockedHere ? locations?.find((l) => l.id === lockedHere) : undefined;

  return (
    <>
      <TopBar
        title={store ? store.name : term.Stores}
        subtitle={
          store
            ? `This tab only changes ${store.name}. Add or delete ${term.stores} in your main tab.`
            : [has("TIMESHEETS") && "Where staff clock in", has("WAGES") && "wage budgets"].filter(Boolean).join(" and ").replace(/^w/, "W") || undefined
        }
      />
      <div className="flex max-w-[1100px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
      {isLoading ? (
        <CardSkeleton />
      ) : (
        <div className="grid gap-4 md:gap-5 lg:grid-cols-2 lg:items-start">
          <StoresCard locations={locations ?? []} />
          {has("TIMESHEETS", "WAGES") && (
            <Card padding={false}>
              {/* The first section needs no line above it */}
              <div className="flex flex-col gap-5 px-4 py-4 sm:px-5 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
                <ClockAndBudgets locations={locations ?? []} />
              </div>
            </Card>
          )}
        </div>
      )}
      <p className="text-[13px] text-fg-3">
        People are on <Link to="/manager/employees" className="font-medium text-iris hover:underline">Employees</Link>.
        {has("ROLES") && <> What they do is on <Link to="/manager/roles" className="font-medium text-iris hover:underline">Roles</Link>.</>}
        {" "}What you call your {term.stores} and whether staff work across them is in{" "}
        <Link to="/settings#business" className="font-medium text-iris hover:underline">Settings</Link>.
      </p>
      </div>
    </>
  );
}

function ClockAndBudgets({ locations }: { locations: Location[] }) {
  const { allowsId } = useTabStores();
  const { has } = useFeatures();
  const mine = locations.filter((l) => allowsId(l.id));
  return (
    <>
      {has("TIMESHEETS") && <StoreClockAreas stores={mine} />}
      {has("WAGES") && <StoreBudgets stores={mine} />}
    </>
  );
}

function StoresCard({ locations }: { locations: Location[] }) {
  const { allowsId, lockedHere } = useTabStores();
  const { has } = useFeatures();
  const canAdd = has("MULTI_STORE") || !locations.length;
  const createLocation = useCreateLocation();
  const updateLocation = useUpdateLocation();
  const deleteLocation = useDeleteLocation();
  const [newLocationName, setNewLocationName] = useState("");
  const add = () => newLocationName.trim() && createLocation.mutate(newLocationName.trim(), { onSuccess: () => setNewLocationName("") });
  return (
    <Card padding={false}>
      <CardHeader title={lockedHere ? term.Store : term.Stores} subtitle={lockedHere ? undefined : `${locations.length} ${locations.length === 1 ? term.store : term.stores}`} divided />
      <div className="flex flex-col gap-1 px-4 pb-2 pt-3 sm:px-5">
        {!lockedHere && canAdd && (
          <div className="flex gap-2.5 pb-1">
            <Input
              id="newLocation"
              aria-label={`New ${term.store} name`}
              placeholder={`New ${term.store} name`}
              value={newLocationName}
              onChange={(e) => setNewLocationName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              wrapperClassName="flex-1"
            />
            <Button onClick={add} loading={createLocation.isPending} disabled={!newLocationName.trim()}>
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
        )}
        {!canAdd && <p className="pb-1 text-[13px] text-fg-3">Your plan doesn't include adding another {term.store}.</p>}
        {locations.length > 0 ? (
          <div className="divide-y divide-line-soft">
            {/* In a tab locked to one store, only that store */}
            {locations
              .filter((loc) => !lockedHere || loc.id === lockedHere)
              .map((loc) => (
                <StoreRow
                  key={loc.id}
                  store={loc}
                  elsewhere={!allowsId(loc.id)}
                  canDelete={!lockedHere}
                  onRename={(name) => updateLocation.mutate({ id: loc.id, name })}
                  onDelete={async () => {
                    const n = loc._count?.users || 0;
                    const ok = await confirmAction({
                      title: `Delete ${loc.name}?`,
                      body: n
                        ? `${n} ${n === 1 ? "person is" : "people are"} based there and will have no home ${term.store}. Its rotas stay, without ${term.aStore}.`
                        : `Its rotas stay, without ${term.aStore}.`,
                      confirmLabel: `Delete ${term.store}`,
                    });
                    if (ok) deleteLocation.mutate(loc.id);
                  }}
                />
              ))}
          </div>
        ) : (
          <p className="py-3 text-sm text-fg-3">No {term.stores} yet. Add one above.</p>
        )}
      </div>
    </Card>
  );
}

// A store with rename in place
function StoreRow({
  store,
  elsewhere,
  canDelete = true,
  onRename,
  onDelete,
}: {
  store: Location;
  elsewhere?: boolean;
  canDelete?: boolean;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(store.name);
  const save = () => {
    if (name.trim() && name.trim() !== store.name) onRename(name.trim());
    setEditing(false);
  };
  return (
    <div className="flex items-center gap-2 py-3">
      {editing ? (
        <Input
          aria-label={`${term.Store} name`}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              e.stopPropagation();
              setName(store.name);
              setEditing(false);
            }
          }}
          wrapperClassName="flex-1"
        />
      ) : (
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{store.name}</p>
          <p className="text-xs text-fg-3">{elsewhere ? "Open in another tab, change it there" : `${store._count?.users || 0} ${store._count?.users === 1 ? "employee" : "employees"}`}</p>
        </div>
      )}
      {elsewhere ? null : editing ? (
        <Button size="sm" onClick={save}>Save</Button>
      ) : (
        <button onClick={() => setEditing(true)} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 hover:bg-line-soft hover:text-fg" aria-label={`Rename ${store.name}`} title="Rename">
          <Pencil className="h-4 w-4" />
        </button>
      )}
      {!elsewhere && canDelete && (
        <button onClick={onDelete} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-bad-soft hover:text-bad" aria-label={`Delete ${store.name}`} title={`Delete ${term.store}`}>
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function StoresPage() {
  const isDesktop = useIsDesktop();
  const { isOwner } = usePermissions();
  // Store managers used to have categories here
  if (!isOwner) return <Navigate to="/manager/roles" replace />;
  return isDesktop ? <StoresPageDesktop /> : <PhoneStores />;
}
