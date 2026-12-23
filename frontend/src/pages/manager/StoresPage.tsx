import { useState } from "react";
import clsx from "clsx";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { CardSkeleton } from "../../components/ui/Skeleton";
import { StoreBudgets } from "../../components/pay/StoreBudgets";
import { StoreClockAreas } from "../../components/pay/StoreClockAreas";
import { confirmAction } from "../../lib/confirm";
import { useTabStores } from "../../hooks/useTabStores";
import { usePermissions } from "../../hooks/usePermissions";
import { useLocations, useCreateLocation, useDeleteLocation, useUpdateLocation } from "../../hooks/useLocations";
import { useCategories, useCreateCategory, useDeleteCategory, useUpdateCategory } from "../../hooks/useCategories";
import type { Category, Location } from "../../types";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneStores } from "../../phone/Stores";

const PRESET_COLORS = ["#5B5BD6", "#059669", "#DC2626", "#D97706", "#7C3AED", "#0891B2", "#EA580C", "#DB2777"];

// The business's stores (owners) and staff categories (owners and store managers), in one place
// rather than tucked behind buttons on Employees
function StoresPageDesktop() {
  const { isOwner, canSeeCategoryNames } = usePermissions();
  const { lockedHere } = useTabStores();
  const { data: locations, isLoading } = useLocations();
  const store = lockedHere ? locations?.find((l) => l.id === lockedHere) : undefined;

  if (!isOwner && !canSeeCategoryNames) {
    return (
      <>
        <TopBar title="Categories" />
        <p className="text-sm text-fg-3">Only owners and managers can change these.</p>
      </>
    );
  }

  return (
    <>
      <TopBar
        title={isOwner ? (store ? store.name : term.Stores) : "Categories"}
        subtitle={
          isOwner
            ? store
              ? `This tab only changes ${store.name}. Add or delete ${term.stores} in your main tab.`
              : `Your ${term.stores}, where staff clock in, wage budgets and staff categories`
            : `Group your staff, e.g. by role, so rotas are easy to read`
        }
      />
      <div className="flex max-w-[1100px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
      {isLoading ? (
        <CardSkeleton />
      ) : (
        <div className="grid gap-4 md:gap-5 lg:grid-cols-2 lg:items-start">
          {isOwner && (
            <div className="flex flex-col gap-4 md:gap-5">
              <StoresCard locations={locations ?? []} />
              <Card padding={false}>
                {/* The first section needs no line above it */}
                <div className="flex flex-col gap-5 px-4 py-4 sm:px-5 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
                  <ClockAndBudgets locations={locations ?? []} />
                </div>
              </Card>
            </div>
          )}
          {canSeeCategoryNames && <CategoriesCard locations={locations ?? []} />}
        </div>
      )}
      <p className="text-[13px] text-fg-3">
        People are on <Link to="/manager/employees" className="font-medium text-iris hover:underline">Employees</Link>.
        {isOwner && (
          <>
            {" "}What you call your {term.stores} and whether staff work across them is in{" "}
            <Link to="/settings#business" className="font-medium text-iris hover:underline">Settings</Link>.
          </>
        )}
      </p>
      </div>
    </>
  );
}

function ClockAndBudgets({ locations }: { locations: Location[] }) {
  const { allowsId } = useTabStores();
  const mine = locations.filter((l) => allowsId(l.id));
  return (
    <>
      <StoreClockAreas stores={mine} />
      <StoreBudgets stores={mine} />
    </>
  );
}

function StoresCard({ locations }: { locations: Location[] }) {
  const { allowsId, lockedHere } = useTabStores();
  const createLocation = useCreateLocation();
  const updateLocation = useUpdateLocation();
  const deleteLocation = useDeleteLocation();
  const [newLocationName, setNewLocationName] = useState("");
  const add = () => newLocationName.trim() && createLocation.mutate(newLocationName.trim(), { onSuccess: () => setNewLocationName("") });
  return (
    <Card padding={false}>
      <CardHeader title={lockedHere ? term.Store : term.Stores} subtitle={lockedHere ? undefined : `${locations.length} ${locations.length === 1 ? term.store : term.stores}`} divided />
      <div className="flex flex-col gap-1 px-4 pb-2 pt-3 sm:px-5">
        {!lockedHere && (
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

export function CategoriesCard({ locations }: { locations: Location[] }) {
  const { isOwner, sharedStaff } = usePermissions();
  const { allowsId } = useTabStores();
  const { data: categories } = useCategories(true);
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState(PRESET_COLORS[0]);
  const [newCategoryStore, setNewCategoryStore] = useState("");
  const categoryStores = locations.filter((l) => allowsId(l.id));
  const multiStore = locations.length > 1;
  const shown = (categories ?? []).filter((cat) => !cat.locationId || allowsId(cat.locationId));
  const add = () =>
    newCategoryName.trim() &&
    createCategory.mutate(
      // Shared staff: categories are business-wide
      { name: newCategoryName.trim(), color: newCategoryColor, locationId: sharedStaff ? undefined : newCategoryStore || categoryStores[0]?.id },
      { onSuccess: () => setNewCategoryName("") },
    );
  return (
    <Card padding={false}>
      <CardHeader title="Categories" subtitle="Group staff (e.g. Supervisors, Tills). Their shifts take the colour." divided />
      <div className="flex flex-col gap-2.5 px-4 pb-2 pt-3 sm:px-5">
        <div className="flex gap-2.5">
          <Input
            id="newCategory"
            aria-label="New category name"
            placeholder="New category name"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            wrapperClassName="flex-1"
          />
          <Button onClick={add} loading={createCategory.isPending} disabled={!newCategoryName.trim()}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
        {isOwner && multiStore && !sharedStaff && (
          <Select
            id="newCategoryStore"
            aria-label={`${term.Store} for the new category`}
            options={categoryStores.map((l) => ({ value: l.id, label: l.name }))}
            value={newCategoryStore || categoryStores[0]?.id}
            onChange={(e) => setNewCategoryStore(e.target.value)}
          />
        )}
        <ColourSwatches value={newCategoryColor} onChange={setNewCategoryColor} />
        {shown.length > 0 ? (
          <div className="mt-1 divide-y divide-line-soft border-t border-line-soft">
            {shown.map((cat) => (
              <CategoryRow
                key={cat.id}
                category={cat}
                storeLabel={isOwner && multiStore ? cat.location?.name : undefined}
                onSave={(data) => updateCategory.mutate({ id: cat.id, data })}
                onDelete={async () => {
                  const n = cat._count?.users || 0;
                  const ok = await confirmAction({
                    title: `Delete ${cat.name}?`,
                    body: n ? `${n} ${n === 1 ? "person loses" : "people lose"} this category. Their shifts keep the default colour.` : "No one is in it.",
                    confirmLabel: "Delete category",
                  });
                  if (ok) deleteCategory.mutate(cat.id);
                }}
              />
            ))}
          </div>
        ) : (
          <p className="py-3 text-sm text-fg-3">No categories yet. Add one above.</p>
        )}
      </div>
    </Card>
  );
}

function ColourSwatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Category colour" className="flex flex-wrap items-center gap-2">
      {PRESET_COLORS.map((c) => {
        const selected = value.toLowerCase() === c.toLowerCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`Colour ${c}`}
            onClick={() => onChange(c)}
            className={clsx("flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-transform", !selected && "hover:scale-110")}
            style={{ backgroundColor: c, boxShadow: selected ? `0 0 0 2px #fff, 0 0 0 4px ${c}` : undefined }}
          >
            {selected && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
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

// A category with rename and recolour in place
function CategoryRow({
  category,
  storeLabel,
  onSave,
  onDelete,
}: {
  category: Category;
  storeLabel?: string;
  onSave: (data: { name?: string; color?: string }) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [color, setColor] = useState(category.color);
  const save = () => {
    const data: { name?: string; color?: string } = {};
    if (name.trim() && name.trim() !== category.name) data.name = name.trim();
    if (color !== category.color) data.color = color;
    if (Object.keys(data).length) onSave(data);
    setEditing(false);
  };
  if (editing) {
    return (
      <div className="flex flex-col gap-3 py-3">
        <div className="flex gap-2">
          <Input
            aria-label="Category name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            wrapperClassName="flex-1"
          />
          <Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </div>
        <ColourSwatches value={color} onChange={setColor} />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5 py-3">
      <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{category.name}</p>
        <p className="text-xs text-fg-3">
          {storeLabel ? `${storeLabel} · ` : ""}
          {category._count?.users || 0} {category._count?.users === 1 ? "employee" : "employees"}
        </p>
      </div>
      <button onClick={() => setEditing(true)} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 hover:bg-line-soft hover:text-fg" aria-label={`Edit ${category.name}`} title="Rename or recolour">
        <Pencil className="h-4 w-4" />
      </button>
      <button onClick={onDelete} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-bad-soft hover:text-bad" aria-label={`Delete ${category.name}`} title="Delete category">
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function StoresPage() {
  const isDesktop = useIsDesktop();
  return isDesktop ? <StoresPageDesktop /> : <PhoneStores />;
}
