import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Modal } from "../../components/ui/Modal";
import { CardSkeleton } from "../../components/ui/Skeleton";
import { PasswordField } from "../../components/ui/PasswordField";
import { Segmented } from "../../components/ui/Segmented";
import { Chips } from "../../components/ui/Chips";
import { Menu } from "../../components/ui/Menu";
import { toast } from "../../components/ui/Toast";
import { confirmAction } from "../../lib/confirm";
import { openPerson } from "../../lib/overlays";
import { StorePicker } from "../../components/layout/StorePicker";
import { useStoreView } from "../../hooks/useStoreView";
import { useTabStores } from "../../hooks/useTabStores";
import { PayRateSection } from "../../components/pay/PayRateSection";
import { usePhotoMap, useRemovePhotoFor } from "../../hooks/usePhotos";
import { StoreBudgets } from "../../components/pay/StoreBudgets";
import { StoreClockAreas } from "../../components/pay/StoreClockAreas";
import { EmptyState } from "../../components/ui/EmptyState";
import { useUsers, useCreateUser, useDisableUser, useEnableUser, useResetPassword, useUpdateUser, useDeleteUser } from "../../hooks/useUsers";
import { useLocations, useCreateLocation, useDeleteLocation, useUpdateLocation } from "../../hooks/useLocations";
import { useCategories, useCreateCategory, useDeleteCategory, useUpdateCategory } from "../../hooks/useCategories";
import { useAuthStore } from "../../stores/authStore";
import { usePermissions } from "../../hooks/usePermissions";
import { Users, Plus, UserX, UserCheck, KeyRound, MapPin, Trash2, Search, ChevronsUpDown, Pencil, Tag, Check, IdCard, ImageOff } from "lucide-react";
import { Card } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { compactFieldClass } from "../../components/ui/styles";
import clsx from "clsx";
import type { Category, Location, User } from "../../types";
import { STAFF_ROLES } from "../../types";
import { term } from "../../lib/terms";

const PRESET_COLORS = [
  "#5B5BD6",
  "#059669",
  "#DC2626",
  "#D97706",
  "#7C3AED",
  "#0891B2",
  "#EA580C",
  "#DB2777",
];

interface CreateEmployeeForm {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  locationId: string;
  categoryId: string;
}

interface EditEmployeeForm {
  firstName: string;
  lastName: string;
  email: string;
  locationId: string;
  categoryId: string;
  access: "EMPLOYEE" | "ASSISTANT" | "MANAGER";
}

function FilterSelect({ value, onChange, options, label }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; label: string }) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={clsx(compactFieldClass, "h-[38px] cursor-pointer appearance-none pr-8 text-sm")}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
    </div>
  );
}

export function EmployeesPage() {
  const currentUser = useAuthStore((s) => s.user);
  const { isOwner, isStoreManager, isAssistantManager, storeOptions, canEditStoreId, canSeeCategoryNames, seesCategoryNamesFor, homeStore, sharedStaff } =
    usePermissions();
  const { data: users, isLoading } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const { data: categories } = useCategories(canSeeCategoryNames);
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const disableUser = useDisableUser();
  const enableUser = useEnableUser();
  const resetPassword = useResetPassword();
  const deleteUserMut = useDeleteUser();
  const createLocation = useCreateLocation();
  const deleteLocation = useDeleteLocation();
  const createCategory = useCreateCategory();
  const deleteCategory = useDeleteCategory();
  const updateCategory = useUpdateCategory();
  const updateLocation = useUpdateLocation();
  const [params, setParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [showLocations, setShowLocations] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState(PRESET_COLORS[0]);
  // The owner picks which store a new category is for; store managers always use their own
  const [newCategoryStore, setNewCategoryStore] = useState("");
  const [filter, setFilter] = useState("");
  // The store chosen in the sidebar; "" shows everyone
  const { storeId: sharedStore, inScope } = useStoreView("employees");
  // A tab opened for one store changes only that store; a store open in its own tab is changed there
  const { allowsId, lockedHere } = useTabStores();
  const categoryStores = (locations ?? []).filter((l) => allowsId(l.id));
  const [categoryFilter, setCategoryFilter] = useState("");
  // Stores a store manager may also edit (owner only)
  const [storeAccess, setStoreAccess] = useState<Record<string, "view" | "edit">>({});
  // Other stores this person also works at (set by the owner or a store manager)
  const [workStoreIds, setWorkStoreIds] = useState<string[]>([]);
  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isDirty: createDirty } } = useForm<CreateEmployeeForm>();
  const editForm = useForm<EditEmployeeForm>();
  const resetForm = useForm<{ newPassword: string }>();

  useEffect(() => {
    if (editingUser) {
      editForm.reset({
        firstName: editingUser.firstName,
        lastName: editingUser.lastName,
        email: editingUser.email,
        locationId: editingUser.locationId || "",
        categoryId: editingUser.categoryId || "",
        access: editingUser.role === "MANAGER" ? "MANAGER" : editingUser.isAssistantManager ? "ASSISTANT" : "EMPLOYEE",
      });
      setStoreAccess(Object.fromEntries((editingUser.storeAccess ?? []).map((a) => [a.locationId, a.canEdit ? "edit" : "view"])));
      setWorkStoreIds(editingUser.workStores?.map((w) => w.locationId) ?? []);
    }
  }, [editingUser, editForm]);

  // Links from notifications and the person panel: ?reset=<id> opens their password reset, ?person=<id> their details
  useEffect(() => {
    const resetId = params.get("reset");
    const personId = params.get("person");
    if (params.get("add")) {
      // From search's "new person": the name and email typed there
      const first = params.get("first");
      const last = params.get("last");
      const email = params.get("email");
      if (first) setValue("firstName", first);
      if (last) setValue("lastName", last);
      if (email) setValue("email", email);
      setShowCreate(true);
      setParams({}, { replace: true });
      return;
    }
    if (!resetId && !personId) return;
    if (resetId) setResetUserId(resetId);
    if (personId) {
      const u = users?.find((x) => x.id === personId);
      if (!u) return;
      if (canEdit(u)) setEditingUser(u);
      else openPerson(u.id);
    }
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, users]);

  const onCreateSubmit = (data: CreateEmployeeForm) => {
    createUser.mutate(
      {
        ...data,
        role: "EMPLOYEE",
        // Shared staff belong to no site
        locationId: sharedStaff ? undefined : data.locationId || undefined,
        categoryId: seesCategoryNamesFor(data.locationId) ? data.categoryId || undefined : undefined,
      },
      {
        onSuccess: () => {
          setShowCreate(false);
          reset();
        },
      },
    );
  };

  // Staff can only be placed at stores this person runs
  const locationOptions = storeOptions(locations, "id");

  const multiStore = (locations?.length ?? 0) > 1;
  const categoryLabel = (c: { name: string; location?: { name: string } | null }) =>
    (isOwner || sharedStaff) && multiStore && c.location ? `${c.name} · ${c.location.name}` : c.name;
  // Categories belong to one store, so only that store's are offered (plus business-wide ones, which
  // is all of them when staff are shared across sites)
  const categoryOptionsFor = (storeId: string) => [
    { value: "", label: "No category" },
    ...(categories?.filter((c) => sharedStaff || !c.locationId || c.locationId === storeId).map((c) => ({ value: c.id, label: categoryLabel(c) })) || []),
  ];
  // Shared staff: plain employees belong to no site (managers and assistant managers still look after one)
  const sitelessRole = (role: string | undefined, assistant: boolean | undefined) => sharedStaff && (role ?? "EMPLOYEE") === "EMPLOYEE" && !assistant;
  const createStore = watch("locationId");

  // Deactivating is easy to undo: it's one tap back
  const deactivate = (user: User) =>
    disableUser.mutate(user.id, {
      onSuccess: () =>
        toast(`${user.firstName} ${user.lastName} deactivated`, "info", {
          action: { label: "Undo", onClick: () => enableUser.mutate(user.id) },
        }),
    });

  const alsoWorksAt = (user: User) =>
    user.workStores
      ?.map((w) => locations?.find((l) => l.id === w.locationId)?.name)
      .filter(Boolean)
      .join(", ");

  // Mirrors the server: the owner manages everyone; store managers manage employees at their stores;
  // assistant managers manage regular employees at theirs. Nobody below the owner edits themselves.
  const canEdit = (user: User) => {
    if (isOwner) return true;
    if (user.id === currentUser?.id || user.role !== "EMPLOYEE") return false;
    if (isAssistantManager && user.isAssistantManager) return false;
    // Shared staff belong to the whole business
    if (sharedStaff && !user.isAssistantManager) return true;
    return canEditStoreId(user.locationId);
  };
  const editAccess = editForm.watch("access");
  const editStore = editForm.watch("locationId");
  const editSiteless = sitelessRole(editAccess === "MANAGER" ? "MANAGER" : "EMPLOYEE", editAccess === "ASSISTANT");

  const storeFilter = sharedStore ?? "";

  // "" = all, "none" = not set, otherwise an id
  const matchesFilter = (value: string | null | undefined, selected: string) =>
    !selected || (selected === "none" ? !value : value === selected);
  const filteredUsers = users?.filter(
    (u) =>
      `${u.firstName} ${u.lastName}`.toLowerCase().includes(filter.toLowerCase()) &&
      // Shared staff show whichever store is picked: they work at all of them
      (sitelessRole(u.role, u.isAssistantManager) ||
        (matchesFilter(u.locationId, storeFilter) &&
          // On "all stores" with some open in other tabs, people based at those stay in those tabs
          (storeFilter || inScope(u.locationId)))) &&
      matchesFilter(u.categoryId, categoryFilter),
  );
  const isFiltering = Boolean(filter || storeFilter || categoryFilter);

  // Grouped under category headings like the Holidays page. Categories only show for staff the viewer
  // can see them for, so staff at other stores are grouped by store instead. Order: categories,
  // uncategorised, then other stores.
  const groups: { key: string; rank: number; name: string; color?: string; users: User[] }[] = [];
  for (const user of filteredUsers ?? []) {
    // Shared staff aren't at "another store": they're everyone's
    const otherStore = homeStore && user.locationId !== homeStore.id && !sitelessRole(user.role, user.isAssistantManager);
    const group = user.category?.name
      ? { key: user.category.id, rank: 0, name: categoryLabel(user.category), color: user.category.color }
      : otherStore
        ? { key: `store:${user.locationId ?? ""}`, rank: 2, name: user.location?.name ?? `No ${term.store}` }
        : { key: "", rank: 1, name: "No category" };
    let existing = groups.find((g) => g.key === group.key);
    if (!existing) {
      existing = { ...group, users: [] };
      groups.push(existing);
    }
    existing.users.push(user);
  }
  groups.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  // A lone "No category" heading would just be noise
  const showHeadings = groups.length > 1 || Boolean(groups[0]?.key);

  const photos = usePhotoMap();
  const removePhoto = useRemovePhotoFor();
  // Owners (and system admins) can take down an unsuitable picture
  const removePhotoOf = async (user: User) =>
    (await confirmAction({
      title: `Remove ${user.firstName}'s profile picture?`,
      body: `Their initials show instead. ${user.firstName} is told, and can add a different one.`,
      confirmLabel: "Remove picture",
    })) && removePhoto.mutate(user.id);

  const rowActions = (user: User) => (
    <Menu
      label={`Actions for ${user.firstName} ${user.lastName}`}
      items={[
        { label: "View details", icon: IdCard, onSelect: () => openPerson(user.id) },
        { label: "Edit employee", icon: Pencil, onSelect: () => setEditingUser(user), hidden: !canEdit(user) },
        { label: "Reset password", icon: KeyRound, onSelect: () => setResetUserId(user.id), hidden: !canEdit(user) },
        {
          label: "Remove profile picture",
          icon: ImageOff,
          onSelect: () => removePhotoOf(user),
          hidden: !photos.has(user.id) || (!isOwner && currentUser?.role !== "SYSTEM_ADMIN") || user.id === currentUser?.id,
        },
        { label: "Deactivate", icon: UserX, onSelect: () => deactivate(user), danger: true, hidden: !canEdit(user) || !user.active },
        { label: "Reactivate", icon: UserCheck, onSelect: () => enableUser.mutate(user.id), hidden: !canEdit(user) || !!user.active },
        {
          label: "Delete for good",
          icon: Trash2,
          danger: true,
          hidden: currentUser?.role !== "SYSTEM_ADMIN",
          onSelect: async () => {
            const ok = await confirmAction({
              title: `Delete ${user.firstName} ${user.lastName}?`,
              body: "Their account is removed and this can't be undone. To keep their history, deactivate them instead.",
              confirmLabel: "Delete",
            });
            if (ok) deleteUserMut.mutate(user.id);
          },
        },
      ]}
    />
  );
  const resetUser = users?.find((u) => u.id === resetUserId);

  return (
    <>
      <TopBar
        title="Employees"
        subtitle={`${users?.length || 0} people`}
        actions={
          <>
            {canSeeCategoryNames && (
              <Button variant="secondary" onClick={() => setShowCategories(true)}>
                <Tag className="h-4 w-4" /> Categories
              </Button>
            )}
            {/* A tab locked to one store manages just that store; the main tab manages the rest */}
            {isOwner && (
              <Button variant="secondary" onClick={() => setShowLocations(true)}>
                <MapPin className="h-4 w-4" /> {lockedHere ? term.Store : term.Stores}
              </Button>
            )}
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> Add employee
            </Button>
          </>
        }
      />
      <div className="flex max-w-[1200px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
            <input
              type="search"
              aria-label="Search employees"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search employees"
              className={clsx(compactFieldClass, "h-[38px] w-full pl-8 text-sm sm:w-[240px]")}
            />
          </div>
          <StorePicker screen="employees" />
          {canSeeCategoryNames && categories && categories.length > 0 && (
            <FilterSelect
              label="Category"
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { value: "", label: "All categories" },
                ...categories.map((c) => ({ value: c.id, label: categoryLabel(c) })),
                { value: "none", label: "No category" },
              ]}
            />
          )}
        </div>

        {isLoading ? (
          <CardSkeleton rows={6} />
        ) : filteredUsers?.length === 0 ? (
          <Card>
            <EmptyState
              icon={Users}
              title={isFiltering ? "No matches" : "No employees"}
              description={isFiltering ? "No employees match your filters." : "Add your first employee to get started."}
              action={
                !isFiltering ? (
                  <Button onClick={() => setShowCreate(true)}>
                    <Plus className="h-4 w-4" /> Add employee
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          groups.map((group) => (
            <Card key={group.key || "none"} padding={false} className="overflow-hidden">
              {showHeadings && (
                <div className="flex items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
                  {group.color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />}
                  <h2 className="flex-1 text-[15px] font-semibold">{group.name}</h2>
                  <span className="tnum text-[13px] text-fg-3">{group.users.length}</span>
                </div>
              )}
              <ul className="divide-y divide-line-soft">
                {group.users.map((user) => (
                  <li key={user.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3 sm:px-5">
                    <div className="flex min-w-0 flex-1 basis-[260px] items-center gap-3">
                      <Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} size="lg" className={!user.active ? "opacity-50" : undefined} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {/* Assistant managers see a category's colour but not its name */}
                          {user.category?.color && !user.category.name && (
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: user.category.color }} />
                          )}
                          <button type="button" onClick={() => openPerson(user.id)} className="text-left text-[15px] font-semibold underline-offset-2 hover:underline">
                            {user.firstName} {user.lastName}
                          </button>
                          {user.role === "MANAGER" && <Badge variant="blue">{term.Store} manager</Badge>}
                          {user.isAssistantManager && <Badge variant="yellow">Assistant manager</Badge>}
                        </div>
                        <div className="truncate text-[13px] text-fg-3">{user.email}</div>
                        {alsoWorksAt(user) && <div className="text-xs text-iris">Also works at {alsoWorksAt(user)}</div>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:w-auto">
                      {user.location && (
                        <span className="hidden items-center gap-1 rounded-full bg-canvas px-2.5 py-1 text-[12px] font-medium text-fg-2 sm:inline-flex">
                          <MapPin className="h-3 w-3 text-fg-3" />
                          {user.location.name}
                        </span>
                      )}
                      {!user.active && <span className="whitespace-nowrap rounded-full bg-bad-soft px-2 py-0.5 text-xs font-medium text-bad">Deactivated</span>}
                      <div className="ml-auto flex items-center">{rowActions(user)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))
        )}
      </div>

      {/* Add Employee modal */}
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        dirty={createDirty}
        title="Add employee"
        description="They sign in with this email and password"
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" form="add-employee-form" loading={createUser.isPending}>Add employee</Button>
          </div>
        }
      >
        <form id="add-employee-form" onSubmit={handleSubmit(onCreateSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Input id="firstName" label="First name" autoComplete="off" error={errors.firstName?.message} {...register("firstName", { required: "Required" })} />
            <Input id="lastName" label="Last name" autoComplete="off" error={errors.lastName?.message} {...register("lastName", { required: "Required" })} />
          </div>
          <Input id="email" label="Email" type="email" autoComplete="off" error={errors.email?.message} {...register("email", { required: "Required" })} />
          <PasswordField
            id="password"
            label="Password"
            autoComplete="new-password"
            hint="At least 8 characters. Generate one, then copy it to send them."
            error={errors.password?.message}
            onGenerate={(pw) => setValue("password", pw, { shouldValidate: true })}
            {...register("password", { required: "Required", minLength: { value: 8, message: "At least 8 characters" } })}
          />
          <div className={clsx("grid gap-3", seesCategoryNamesFor(createStore) && !sharedStaff && "grid-cols-2")}>
            {sharedStaff ? (
              <p className="text-[13px] text-fg-3">They can be put on any {term.store}'s rota.</p>
            ) : (
              <Select id="locationId" label={`Home ${term.store}`} options={locationOptions} {...register("locationId")} />
            )}
            {seesCategoryNamesFor(createStore) && <Select id="categoryId" label="Category" options={categoryOptionsFor(createStore)} {...register("categoryId")} />}
          </div>
        </form>
      </Modal>

      {/* Edit Employee modal */}
      <Modal
        open={!!editingUser}
        onClose={() => setEditingUser(null)}
        dirty={editForm.formState.isDirty}
        variant="panel"
        title={editingUser ? `${editingUser.firstName} ${editingUser.lastName}` : "Edit employee"}
        description="Edit employee"
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={() => setEditingUser(null)}>Cancel</Button>
            <Button type="submit" form="edit-employee-form" loading={updateUser.isPending}>Save changes</Button>
          </div>
        }
      >
        <form
          id="edit-employee-form"
          onSubmit={editForm.handleSubmit((data) => {
            if (editingUser) {
              updateUser.mutate(
                {
                  id: editingUser.id,
                  data: {
                    firstName: data.firstName,
                    lastName: data.lastName,
                    email: data.email,
                    // Shared staff: plain employees belong to no site
                    locationId: editSiteless ? null : data.locationId || null,
                    // Only the store's manager or the owner sets categories
                    ...(seesCategoryNamesFor(data.locationId) ? { categoryId: data.categoryId || null } : {}),
                    // The owner sets the role; store managers can only make someone an assistant manager
                    ...(isOwner
                      ? {
                          role: data.access === "MANAGER" ? "MANAGER" : "EMPLOYEE",
                          isAssistantManager: data.access === "ASSISTANT",
                          storeAccess:
                            data.access === "MANAGER"
                              ? Object.entries(storeAccess)
                                  .filter(([locationId]) => locationId !== data.locationId)
                                  .map(([locationId, level]) => ({ locationId, canEdit: level === "edit" }))
                              : [],
                        }
                      : isStoreManager
                        ? { isAssistantManager: data.access === "ASSISTANT" }
                        : {}),
                    ...(isOwner || isStoreManager ? { workStoreIds: editSiteless ? [] : workStoreIds.filter((id) => id !== data.locationId) } : {}),
                  },
                },
                { onSuccess: () => setEditingUser(null) },
              );
            }
          })}
          className="flex flex-col gap-4"
        >
          <Section title="Details">
            <div className="grid grid-cols-2 gap-3">
              <Input id="editFirstName" label="First name" error={editForm.formState.errors.firstName?.message} {...editForm.register("firstName", { required: "Required" })} />
              <Input id="editLastName" label="Last name" error={editForm.formState.errors.lastName?.message} {...editForm.register("lastName", { required: "Required" })} />
            </div>
            <Input id="editEmail" label="Email" type="email" error={editForm.formState.errors.email?.message} {...editForm.register("email", { required: "Required" })} />
          </Section>

          <Section title="Where they work">
            <div className={clsx("grid gap-3", seesCategoryNamesFor(editStore) && !editSiteless && "grid-cols-2")}>
              {editSiteless ? (
                <p className="text-[13px] text-fg-3">They work across every {term.store}, so any {term.store}'s rota can include them.</p>
              ) : (
                <Select
                  id="editLocationId"
                  label={sharedStaff ? `${term.Store} they look after` : `Home ${term.store}`}
                  options={locationOptions}
                  {...editForm.register("locationId")}
                />
              )}
              {seesCategoryNamesFor(editStore) && <Select id="editCategoryId" label="Category" options={categoryOptionsFor(editStore)} {...editForm.register("categoryId")} />}
            </div>
            {(isOwner || isStoreManager) && !sharedStaff && (locations?.filter((l) => l.id !== editStore).length ?? 0) > 0 && (
              <div>
                <span className="block text-[13px] font-medium text-fg-2">Also works at</span>
                <span className="mb-2 block text-[12px] text-fg-3">Those {term.stores} can put them on rotas. Shifts there need their home manager's OK.</span>
                <Chips
                  label="Also works at"
                  value={workStoreIds}
                  onChange={setWorkStoreIds}
                  options={(locations ?? []).filter((l) => l.id !== editStore).map((l) => ({ value: l.id, label: l.name }))}
                />
              </div>
            )}
          </Section>

          {(isOwner || isStoreManager) && (
            <Section title="Role">
              <Segmented
                label="Role"
                className="flex w-full"
                value={editAccess ?? "EMPLOYEE"}
                onChange={(v) => editForm.setValue("access", v)}
                options={[
                  { value: "EMPLOYEE", label: "Employee" },
                  { value: "ASSISTANT", label: "Assistant" },
                  ...(isOwner ? [{ value: "MANAGER" as const, label: "Manager" }] : []),
                ]}
              />
              <p className="text-[12px] text-fg-3">
                {editAccess === "ASSISTANT"
                  ? "Can manage employees, approve holidays, edit shifts in the calendar, and see shifts to cover and reports."
                  : editAccess === "MANAGER"
                    ? `Builds rotas and manages staff for their ${term.store}. They only see other ${term.stores} you give them access to.`
                    : "Sees their own shifts, picks up open shifts and asks for holidays."}
              </p>
              {editAccess === "MANAGER" && isOwner && (locations?.filter((l) => l.id !== editStore).length ?? 0) > 0 && (
                <div className="divide-y divide-line-soft rounded-xl border border-line">
                  {locations
                    ?.filter((l) => l.id !== editStore)
                    .map((l) => (
                      <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="text-[13px]">{l.name}</span>
                        <Segmented
                          size="sm"
                          label={`Access to ${l.name}`}
                          value={storeAccess[l.id] ?? "none"}
                          onChange={(v) =>
                            setStoreAccess(({ [l.id]: _old, ...rest }) => (v === "none" ? rest : { ...rest, [l.id]: v as "view" | "edit" }))
                          }
                          options={[
                            { value: "none", label: "None" },
                            { value: "view", label: "View" },
                            { value: "edit", label: "Edit" },
                          ]}
                        />
                      </div>
                    ))}
                </div>
              )}
            </Section>
          )}
        </form>
        {isOwner && editingUser && <PayRateSection userId={editingUser.id} firstName={editingUser.firstName} />}
      </Modal>

      {/* Reset Password modal */}
      <Modal
        open={!!resetUserId}
        onClose={() => setResetUserId(null)}
        title={resetUser ? `New password for ${resetUser.firstName}` : "Reset password"}
        description="They'll use it next time they sign in"
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={() => setResetUserId(null)}>Cancel</Button>
            <Button type="submit" form="reset-password-form" loading={resetPassword.isPending}>Set password</Button>
          </div>
        }
      >
        <form
          id="reset-password-form"
          onSubmit={resetForm.handleSubmit((data) => {
            if (resetUserId) {
              resetPassword.mutate(
                { id: resetUserId, newPassword: data.newPassword },
                { onSuccess: () => { setResetUserId(null); resetForm.reset(); } },
              );
            }
          })}
          className="flex flex-col gap-4"
        >
          <PasswordField
            id="newPassword"
            label="New password"
            autoComplete="new-password"
            hint="Generate one and copy it, so you can send it to them."
            error={resetForm.formState.errors.newPassword?.message}
            onGenerate={(pw) => resetForm.setValue("newPassword", pw, { shouldValidate: true })}
            {...resetForm.register("newPassword", { required: "Required", minLength: { value: 8, message: "At least 8 characters" } })}
          />
        </form>
      </Modal>

      {/* Manage Locations modal */}
      <Modal
        open={showLocations}
        onClose={() => setShowLocations(false)}
        title={lockedHere ? (locations?.find((l) => l.id === lockedHere)?.name ?? term.Store) : term.Stores}
        description={lockedHere ? `This tab only changes this ${term.store}. Add or delete ${term.stores} in your main tab.` : undefined}
      >
        <div className="flex flex-col gap-4">
          {!lockedHere && (
          <div className="flex gap-2.5">
            <Input
              id="newLocation"
              aria-label={`New ${term.store} name`}
              placeholder={`New ${term.store} name`}
              value={newLocationName}
              onChange={(e) => setNewLocationName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newLocationName.trim()) {
                  createLocation.mutate(newLocationName.trim(), { onSuccess: () => setNewLocationName("") });
                }
              }}
              wrapperClassName="flex-1"
            />
            <Button
              onClick={() => {
                if (newLocationName.trim()) {
                  createLocation.mutate(newLocationName.trim(), {
                    onSuccess: () => setNewLocationName(""),
                  });
                }
              }}
              loading={createLocation.isPending}
            >
              Add
            </Button>
          </div>
          )}
          {locations && locations.length > 0 ? (
            <div className="divide-y divide-line-soft">
              {/* In a tab locked to one store, only that store */}
              {locations.filter((loc) => !lockedHere || loc.id === lockedHere).map((loc) => (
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
                      body: n ? `${n} ${n === 1 ? "person is" : "people are"} based there and will have no home ${term.store}. Its rotas stay, without ${term.aStore}.` : `Its rotas stay, without ${term.aStore}.`,
                      confirmLabel: `Delete ${term.store}`,
                    });
                    if (ok) deleteLocation.mutate(loc.id);
                  }}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-fg-3">No {term.stores} yet. Add one above.</p>
          )}
          <StoreClockAreas stores={(locations ?? []).filter((l) => allowsId(l.id))} />
          <StoreBudgets stores={(locations ?? []).filter((l) => allowsId(l.id))} />
        </div>
      </Modal>

      {/* Manage Categories modal */}
      <Modal open={showCategories} onClose={() => setShowCategories(false)} title="Categories">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2.5">
            <div className="flex gap-2.5">
              <Input
                id="newCategory"
                aria-label="New category name"
                placeholder="New category name"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                wrapperClassName="flex-1"
              />
              <Button
                onClick={() => {
                  if (newCategoryName.trim()) {
                    createCategory.mutate(
                      // Shared staff: categories are business-wide
                      { name: newCategoryName.trim(), color: newCategoryColor, locationId: sharedStaff ? undefined : newCategoryStore || categoryStores[0]?.id },
                      { onSuccess: () => setNewCategoryName("") },
                    );
                  }
                }}
                loading={createCategory.isPending}
              >
                Add
              </Button>
            </div>
            {isOwner && multiStore && !sharedStaff && (
              <Select
                id="newCategoryStore"
                options={categoryStores.map((l) => ({ value: l.id, label: l.name }))}
                value={newCategoryStore || categoryStores[0]?.id}
                onChange={(e) => setNewCategoryStore(e.target.value)}
              />
            )}
            <ColourSwatches value={newCategoryColor} onChange={setNewCategoryColor} />
          </div>
          {categories && categories.length > 0 ? (
            <div className="divide-y divide-line-soft">
              {categories.filter((cat) => !cat.locationId || allowsId(cat.locationId)).map((cat) => (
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
            <p className="text-sm text-fg-3">No categories yet. Add one above.</p>
          )}
        </div>
      </Modal>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line-soft pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-3">{title}</h3>
      {children}
    </section>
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
          {category._count?.users || 0} employees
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
