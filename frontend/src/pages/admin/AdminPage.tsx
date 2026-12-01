import { useState } from "react";
import { useForm, type UseFormRegister } from "react-hook-form";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Badge } from "../../components/ui/Badge";
import { Spinner } from "../../components/ui/Spinner";
import { useUsers, useCreateUser, useDeleteUser } from "../../hooks/useUsers";
import { useBusinesses, useCreateBusiness, useDeleteBusiness, useBusinessActivity, useDeleteBusinessActivity } from "../../hooks/useBusinesses";
import type { BusinessSummary } from "../../api/business.api";
import { describeActivity, formatActivityDate, formatActivityTime } from "../../lib/activity";
import { Plus, Users, Trash2, Building2, Search, MapPin, UserPlus, History } from "lucide-react";
import type { User } from "../../types";

interface OwnerForm {
  // Business name, only used when creating a new business
  name?: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

function roleLabel(user: User) {
  if (user.role === "OWNER") return "Owner";
  if (user.role === "MANAGER") return "Store Manager";
  return user.isAssistantManager ? "Assistant Manager" : "Employee";
}

function OwnerFields({ register }: { register: UseFormRegister<OwnerForm> }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Input id="ownerFirstName" label="First Name" {...register("firstName", { required: true })} />
        <Input id="ownerLastName" label="Last Name" {...register("lastName", { required: true })} />
      </div>
      <Input id="ownerEmail" label="Email" type="email" {...register("email", { required: true })} />
      <Input id="ownerPassword" label="Password" type="password" {...register("password", { required: true, minLength: 8 })} />
    </>
  );
}

// A business's activity log, where entries can be ticked and deleted, or the whole log cleared
function ActivityModal({ businessId, businessName, onClose }: { businessId: string | null; businessName: string; onClose: () => void }) {
  const { data, isLoading } = useBusinessActivity(businessId);
  const deleteActivity = useDeleteBusinessActivity();
  const [selected, setSelected] = useState<string[]>([]);
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  // Ignore ticks for entries that have since been deleted
  const chosen = selected.filter((id) => items.some((i) => i.id === id));

  const close = () => {
    setSelected([]);
    onClose();
  };

  const toggle = (id: string) => setSelected((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));

  const deleteSelected = () => {
    if (!businessId || !chosen.length) return;
    deleteActivity.mutate({ businessId, ids: chosen }, { onSuccess: () => setSelected([]) });
  };

  const deleteAll = () => {
    if (!businessId) return;
    if (confirm(`Delete all ${total} activity ${total === 1 ? "entry" : "entries"} for ${businessName}? This cannot be undone.`)) {
      deleteActivity.mutate({ businessId }, { onSuccess: () => setSelected([]) });
    }
  };

  return (
    <Modal open={!!businessId} onClose={close} title={`Activity · ${businessName}`} className="max-w-[640px]">
      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : !items.length ? (
        <p className="text-sm text-gray-500">No activity recorded for this business.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-[13px] text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 accent-indigo-600"
                checked={chosen.length === items.length}
                onChange={(e) => setSelected(e.target.checked ? items.map((i) => i.id) : [])}
              />
              Select all shown
            </label>
            <p className="text-[12px] text-gray-500">
              {total > items.length ? `Showing the newest ${items.length} of ${total}` : `${total} ${total === 1 ? "entry" : "entries"}`}
            </p>
          </div>
          <div className="max-h-[50vh] overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
            {items.map((log) => {
              const { summary, detail } = describeActivity(log);
              return (
                <label key={log.id} className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50">
                  <input
                    type="checkbox"
                    className="h-4 w-4 mt-0.5 accent-indigo-600 shrink-0"
                    checked={chosen.includes(log.id)}
                    onChange={() => toggle(log.id)}
                  />
                  <div className="min-w-0">
                    <p className="text-[13px] text-gray-700">
                      <span className="font-semibold text-gray-900">{log.user.firstName} {log.user.lastName}</span> {summary}
                    </p>
                    {detail && <p className="text-[12px] text-gray-600">{detail}</p>}
                    <p className="text-[12px] text-gray-400">{formatActivityDate(log.createdAt)}, {formatActivityTime(log.createdAt)}</p>
                  </div>
                </label>
              );
            })}
          </div>
          <div className="flex justify-between gap-2.5 flex-wrap border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="danger" type="button" disabled={deleteActivity.isPending} onClick={deleteAll}>
              <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete all
            </Button>
            <div className="flex gap-2.5 ml-auto">
              <Button variant="secondary" type="button" onClick={close}>Close</Button>
              <Button type="button" disabled={!chosen.length} loading={deleteActivity.isPending} onClick={deleteSelected}>
                Delete selected{chosen.length ? ` (${chosen.length})` : ""}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

// Deleting a business removes everything in it, so the name has to be typed out to confirm
function DeleteBusinessModal({ business, onClose }: { business: BusinessSummary | null; onClose: () => void }) {
  const deleteBusiness = useDeleteBusiness();
  const [typed, setTyped] = useState("");
  const matches = !!business && typed.trim() === business.name.trim();

  const close = () => {
    setTyped("");
    onClose();
  };

  const onDelete = () => {
    if (!business || !matches) return;
    deleteBusiness.mutate({ businessId: business.id, name: typed }, { onSuccess: close });
  };

  const people = business?._count.users ?? 0;
  const stores = business?.locations.length ?? 0;

  return (
    <Modal open={!!business} onClose={close} title={`Delete ${business?.name ?? "business"}`}>
      <form onSubmit={(e) => { e.preventDefault(); onDelete(); }} className="flex flex-col gap-4">
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-800">
          <p className="font-semibold">This permanently deletes the business and everything in it.</p>
          <p className="mt-1">
            {people} {people === 1 ? "person" : "people"} and their logins, {stores} {stores === 1 ? "store" : "stores"}, and
            every rota, shift, holiday, swap, notification, category, template and activity entry. It cannot be undone.
          </p>
        </div>
        <Input
          id="confirmBusinessName"
          label={`Type ${business?.name ?? ""} to confirm`}
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
          <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
          <Button variant="danger" type="submit" disabled={!matches} loading={deleteBusiness.isPending}>
            <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete business
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminPage() {
  const { data: businesses, isLoading: businessesLoading } = useBusinesses();
  const { data: users, isLoading: usersLoading } = useUsers();
  const createBusiness = useCreateBusiness();
  const createUser = useCreateUser();
  const deleteUser = useDeleteUser();
  const [showNewBusiness, setShowNewBusiness] = useState(false);
  const [ownerForBusiness, setOwnerForBusiness] = useState<string | null>(null);
  const [activityForBusiness, setActivityForBusiness] = useState<string | null>(null);
  const [businessToDelete, setBusinessToDelete] = useState<BusinessSummary | null>(null);
  const [businessFilter, setBusinessFilter] = useState("");
  const [search, setSearch] = useState("");
  const businessForm = useForm<OwnerForm>();
  const ownerForm = useForm<OwnerForm>();

  const businessName = (id: string | null) => businesses?.find((b) => b.id === id)?.name ?? "—";

  // Everyone except system admins, so any person can be found and permanently deleted
  const people = (users ?? [])
    .filter((u) => u.role !== "SYSTEM_ADMIN")
    // A filter left on a business that has since been deleted shows everyone
    .filter((u) => !businessFilter || !businesses?.some((b) => b.id === businessFilter) || u.businessId === businessFilter)
    .filter((u) => `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(search.toLowerCase()));

  const onCreateBusiness = ({ name, ...owner }: OwnerForm) => {
    createBusiness.mutate(
      { name: name ?? "", owner },
      { onSuccess: () => { setShowNewBusiness(false); businessForm.reset(); } },
    );
  };

  const onAddOwner = ({ name: _name, ...data }: OwnerForm) => {
    if (!ownerForBusiness) return;
    createUser.mutate(
      { ...data, role: "OWNER", businessId: ownerForBusiness },
      { onSuccess: () => { setOwnerForBusiness(null); ownerForm.reset(); } },
    );
  };

  const onDelete = (user: User) => {
    if (confirm(`Permanently delete ${user.firstName} ${user.lastName}? Their holidays and notifications are removed and their shifts become open. This cannot be undone.`)) {
      deleteUser.mutate(user.id);
    }
  };

  return (
    <>
      <TopBar title="System Admin" />
      <div className="p-4 md:p-6 space-y-6 max-w-[1000px]">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
              <Building2 className="h-4 w-4" /> Businesses
            </h3>
            <Button size="sm" onClick={() => setShowNewBusiness(true)}>
              <Plus className="h-4 w-4 mr-1" /> New Business
            </Button>
          </div>
          {businessesLoading ? (
            <Spinner />
          ) : !businesses?.length ? (
            <p className="text-sm text-gray-500">No businesses yet</p>
          ) : (
            <div className="space-y-2">
              {businesses.map((b) => (
                <div key={b.id} className="flex items-start justify-between gap-3 py-2 border-b last:border-0 flex-wrap">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{b.name}</p>
                    <p className="text-xs text-gray-500">
                      Owner: {b.users.length ? b.users.map((o) => `${o.firstName} ${o.lastName}`).join(", ") : "none"}
                      {" · "}
                      {b._count.users} {b._count.users === 1 ? "person" : "people"}
                    </p>
                    {b.locations.length > 0 && (
                      <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3 w-3" />
                        {b.locations.map((l) => l.name).join(", ")}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button size="sm" variant="secondary" onClick={() => setActivityForBusiness(b.id)}>
                      <History className="h-4 w-4 mr-1" /> Activity
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setOwnerForBusiness(b.id)}>
                      <UserPlus className="h-4 w-4 mr-1" /> Add Owner
                    </Button>
                    <button
                      onClick={() => setBusinessToDelete(b)}
                      className="p-1.5 rounded-lg hover:bg-red-50"
                      title="Delete business"
                      aria-label={`Delete ${b.name}`}
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
              <Users className="h-4 w-4" /> People
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              {businesses && businesses.length > 1 && (
                <select
                  value={businessFilter}
                  onChange={(e) => setBusinessFilter(e.target.value)}
                  className="py-[7px] px-2.5 border border-gray-200 rounded-lg text-[13px] text-gray-800 bg-white outline-none"
                >
                  <option value="">All businesses</option>
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              )}
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search people"
                  className="pl-8 pr-3 py-[7px] border border-gray-200 rounded-lg text-[13px] w-[190px] outline-none bg-white"
                />
              </div>
            </div>
          </div>
          {usersLoading ? (
            <Spinner />
          ) : !people.length ? (
            <p className="text-sm text-gray-500">No people found</p>
          ) : (
            <div className="space-y-2">
              {people.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-3 py-2 border-b last:border-0">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{u.firstName} {u.lastName}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {u.email} · {businessName(u.businessId)}
                      {u.location ? ` · ${u.location.name}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={u.role === "OWNER" ? "purple" : u.role === "MANAGER" ? "blue" : "gray"}>{roleLabel(u)}</Badge>
                    {!u.active && <Badge variant="red">Disabled</Badge>}
                    <button onClick={() => onDelete(u)} className="p-1.5 rounded-lg hover:bg-red-50" title="Permanently delete">
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Modal open={showNewBusiness} onClose={() => setShowNewBusiness(false)} title="New Business">
        <form onSubmit={businessForm.handleSubmit(onCreateBusiness)} className="flex flex-col gap-4">
          <Input id="businessName" label="Business Name" {...businessForm.register("name", { required: true })} />
          <p className="text-[13px] font-semibold text-gray-700 -mb-2">Owner</p>
          <OwnerFields register={businessForm.register} />
          <p className="text-[12px] text-gray-500 -mt-2">The owner can then add stores, store managers and staff.</p>
          <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="secondary" type="button" onClick={() => setShowNewBusiness(false)}>Cancel</Button>
            <Button type="submit" loading={createBusiness.isPending}>Create</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!ownerForBusiness} onClose={() => setOwnerForBusiness(null)} title={`Add Owner · ${businessName(ownerForBusiness)}`}>
        <form onSubmit={ownerForm.handleSubmit(onAddOwner)} className="flex flex-col gap-4">
          <OwnerFields register={ownerForm.register} />
          <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="secondary" type="button" onClick={() => setOwnerForBusiness(null)}>Cancel</Button>
            <Button type="submit" loading={createUser.isPending}>Create</Button>
          </div>
        </form>
      </Modal>
      <ActivityModal
        businessId={activityForBusiness}
        businessName={businessName(activityForBusiness)}
        onClose={() => setActivityForBusiness(null)}
      />
      <DeleteBusinessModal
        business={businessToDelete}
        onClose={() => setBusinessToDelete(null)}
      />
    </>
  );
}
