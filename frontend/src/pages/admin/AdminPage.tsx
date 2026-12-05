import { useEffect, useMemo, useState } from "react";
import { useForm, type UseFormRegister } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TopBar } from "../../components/layout/TopBar";
import { Card, CardHeader } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { compactFieldClass } from "../../components/ui/styles";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Badge } from "../../components/ui/Badge";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { PasswordField } from "../../components/ui/PasswordField";
import { Menu } from "../../components/ui/Menu";
import { toast } from "../../components/ui/Toast";
import { confirmAction } from "../../lib/confirm";
import { useUsers, useCreateUser, useDeleteUser, useDisableUser, useEnableUser, useResetPassword, useSignOutEverywhere } from "../../hooks/useUsers";
import { useBusinesses, useCreateBusiness, useDeleteBusiness, useBusinessActivity, useDeleteBusinessActivity, useRenameBusiness } from "../../hooks/useBusinesses";
import { useNotifications, useMarkRead } from "../../hooks/useNotifications";
import { useAuthStore } from "../../stores/authStore";
import type { BusinessSummary } from "../../api/business.api";
import * as userApi from "../../api/user.api";
import { describeActivity, formatActivityDate, formatActivityTime } from "../../lib/activity";
import { Plus, Users, Trash2, Building2, Search, MapPin, UserPlus, History, KeyRound, Pencil, LogOut, UserX, UserCheck, ShieldCheck } from "lucide-react";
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
        <Input id="ownerFirstName" label="First name" {...register("firstName", { required: true })} />
        <Input id="ownerLastName" label="Last name" {...register("lastName", { required: true })} />
      </div>
      <Input id="ownerEmail" label="Email" type="email" {...register("email", { required: true })} />
      <PasswordField id="ownerPassword" label="Password" autoComplete="new-password" hint="At least 8 characters" {...register("password", { required: true, minLength: 8 })} />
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
    confirmAction({
      title: `Delete all activity for ${businessName}?`,
      body: `All ${total} ${total === 1 ? "entry" : "entries"} will be removed. This can't be undone.`,
      confirmLabel: "Delete all",
    }).then((ok) => ok && deleteActivity.mutate({ businessId }, { onSuccess: () => setSelected([]) }));
  };

  return (
    <Modal open={!!businessId} onClose={close} title={`Activity · ${businessName}`} className="max-w-[640px]">
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : !items.length ? (
        <p className="text-sm text-gray-500">No activity recorded for this business.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-[13px] text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 accent-iris"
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
                    className="h-4 w-4 mt-0.5 accent-iris shrink-0"
                    checked={chosen.includes(log.id)}
                    onChange={() => toggle(log.id)}
                  />
                  <div className="min-w-0">
                    <p className="text-[13px] text-gray-700">
                      <span className="font-semibold text-gray-900">{log.user.firstName} {log.user.lastName}</span> {summary}
                    </p>
                    {detail && <p className="text-[12px] text-gray-600">{detail}</p>}
                    <p className="text-[12px] text-gray-500">{formatActivityDate(log.createdAt)}, {formatActivityTime(log.createdAt)}</p>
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

// Compared the way the name reads on screen, where runs of spaces show as one
function normaliseName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

// Deleting a business removes everything in it, so the name has to be typed out to confirm
function DeleteBusinessModal({ business, onClose }: { business: BusinessSummary | null; onClose: () => void }) {
  const deleteBusiness = useDeleteBusiness();
  const [typed, setTyped] = useState("");
  const matches = !!business && normaliseName(typed) === normaliseName(business.name);

  const reset = () => {
    setTyped("");
    onClose();
  };

  // Stays open until a deletion under way has finished, so it can't close a different business's dialog later
  const close = () => {
    if (!deleteBusiness.isPending) reset();
  };

  const onDelete = () => {
    if (!business || !matches) return;
    deleteBusiness.mutate({ businessId: business.id, name: typed.trim() }, { onSuccess: reset });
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
          <Button variant="secondary" type="button" onClick={close} disabled={deleteBusiness.isPending}>Cancel</Button>
          <Button variant="danger" type="submit" disabled={!matches} loading={deleteBusiness.isPending}>
            <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete business
          </Button>
        </div>
      </form>
    </Modal>
  );
}

const footerClass = "ml-auto flex gap-2";

// "Today 14:05", "Yesterday 09:12", "3 Dec"
function whenText(iso: string) {
  const day = formatActivityDate(iso);
  return day === "Today" || day === "Yesterday" ? `${day.toLowerCase()} ${formatActivityTime(iso)}` : day;
}

// A new password for someone, to send to them yourself (Rota has no email)
function SetPasswordModal({ person, onClose, onDone }: { person: User | null; onClose: () => void; onDone?: (person: User) => void }) {
  const resetPassword = useResetPassword();
  const form = useForm<{ newPassword: string }>();
  const close = () => {
    form.reset();
    onClose();
  };
  return (
    <Modal
      open={!!person}
      onClose={close}
      dirty={form.formState.isDirty}
      title={person ? `New password for ${person.firstName} ${person.lastName}` : "New password"}
      description={person?.email}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={close}>Cancel</Button>
          <Button type="submit" form="admin-password-form" loading={resetPassword.isPending}>Set password</Button>
        </div>
      }
    >
      <form
        id="admin-password-form"
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(({ newPassword }) => {
          if (!person) return;
          resetPassword.mutate({ id: person.id, newPassword }, { onSuccess: () => { onDone?.(person); close(); } });
        })}
      >
        <PasswordField
          id="adminNewPassword"
          label="New password"
          autoComplete="new-password"
          hint="Generate one and copy it, so you can send it to them. They'll use it next time they sign in."
          error={form.formState.errors.newPassword?.message}
          onGenerate={(pw) => form.setValue("newPassword", pw, { shouldValidate: true, shouldDirty: true })}
          {...form.register("newPassword", { required: "Required", minLength: { value: 8, message: "At least 8 characters" } })}
        />
      </form>
    </Modal>
  );
}

// Name and email, e.g. to fix a typo that stops an owner signing in
function EditPersonModal({ person, onClose }: { person: User | null; onClose: () => void }) {
  const qc = useQueryClient();
  const form = useForm<{ firstName: string; lastName: string; email: string }>();
  useEffect(() => {
    if (person) form.reset({ firstName: person.firstName, lastName: person.lastName, email: person.email });
  }, [person, form]);
  const save = useMutation({
    mutationFn: (data: { firstName: string; lastName: string; email: string }) => userApi.updateUser(person!.id, data),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["businesses"] });
      toast(`Saved ${u.firstName} ${u.lastName}`, "success");
      onClose();
    },
    onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't save the changes", "error"),
  });
  const { errors } = form.formState;
  return (
    <Modal
      open={!!person}
      onClose={onClose}
      dirty={form.formState.isDirty}
      title={person ? `Edit ${person.firstName} ${person.lastName}` : "Edit"}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="admin-person-form" loading={save.isPending}>Save</Button>
        </div>
      }
    >
      <form id="admin-person-form" className="flex flex-col gap-4" onSubmit={form.handleSubmit((d) => save.mutate({ ...d, email: d.email.trim() }))}>
        <div className="grid grid-cols-2 gap-3">
          <Input id="editFirstName" label="First name" error={errors.firstName && "Required"} {...form.register("firstName", { required: true })} />
          <Input id="editLastName" label="Last name" error={errors.lastName && "Required"} {...form.register("lastName", { required: true })} />
        </div>
        <Input id="editEmail" label="Email" type="email" error={errors.email && "Required"} {...form.register("email", { required: true })} />
      </form>
    </Modal>
  );
}

function RenameBusinessModal({ business, onClose }: { business: BusinessSummary | null; onClose: () => void }) {
  const rename = useRenameBusiness();
  const form = useForm<{ name: string }>();
  useEffect(() => {
    if (business) form.reset({ name: business.name });
  }, [business, form]);
  return (
    <Modal
      open={!!business}
      onClose={onClose}
      dirty={form.formState.isDirty}
      title={`Rename ${business?.name || "business"}`}
      footer={
        <div className={footerClass}>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="admin-rename-form" loading={rename.isPending}>Rename</Button>
        </div>
      }
    >
      <form
        id="admin-rename-form"
        onSubmit={form.handleSubmit(({ name }) => business && rename.mutate({ businessId: business.id, name: name.trim() }, { onSuccess: onClose }))}
      >
        <Input id="renameBusiness" label="Business name" autoComplete="off" error={form.formState.errors.name && "Required"} {...form.register("name", { required: true, validate: (v) => !!v.trim() })} />
      </form>
    </Modal>
  );
}

export function AdminPage() {
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user?.id);
  const { data: businesses, isLoading: businessesLoading } = useBusinesses();
  const { data: users, isLoading: usersLoading } = useUsers();
  const { data: inbox } = useNotifications(1);
  const createBusiness = useCreateBusiness();
  const createUser = useCreateUser();
  const deleteUser = useDeleteUser();
  const disableUser = useDisableUser();
  const enableUser = useEnableUser();
  const signOut = useSignOutEverywhere();
  const markRead = useMarkRead();
  const [showNewBusiness, setShowNewBusiness] = useState(false);
  const [showNewAdmin, setShowNewAdmin] = useState(false);
  const [ownerForBusiness, setOwnerForBusiness] = useState<string | null>(null);
  const [activityForBusiness, setActivityForBusiness] = useState<string | null>(null);
  const [businessToDelete, setBusinessToDelete] = useState<BusinessSummary | null>(null);
  const [businessToRename, setBusinessToRename] = useState<BusinessSummary | null>(null);
  const [passwordFor, setPasswordFor] = useState<User | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [businessFilter, setBusinessFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "deactivated">("");
  const [search, setSearch] = useState("");
  const businessForm = useForm<OwnerForm>();
  const ownerForm = useForm<OwnerForm>();
  const adminForm = useForm<OwnerForm>();
  const [params, setParams] = useSearchParams();

  const businessName = (id: string | null) => businesses?.find((b) => b.id === id)?.name ?? "—";
  const admins = (users ?? []).filter((u) => u.role === "SYSTEM_ADMIN");
  const everyone = (users ?? []).filter((u) => u.role !== "SYSTEM_ADMIN");

  // Everyone except system admins, so any person can be found, fixed or permanently deleted
  const people = everyone
    // A filter left on a business that has since been deleted shows everyone
    .filter((u) => !businessFilter || !businesses?.some((b) => b.id === businessFilter) || u.businessId === businessFilter)
    .filter((u) => !statusFilter || !u.active)
    .filter((u) => `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(search.toLowerCase()));

  // Owners who can't sign in ask the system admin for a new password; one row per person, newest first
  const requests = useMemo(() => {
    const byPerson = new Map<string, { person: User; ids: string[]; at: string }>();
    for (const n of inbox?.notifications ?? []) {
      const id = n.data?.requestUserId;
      if (n.read || n.data?.type !== "PASSWORD_RESET_REQUEST" || typeof id !== "string") continue;
      const person = users?.find((u) => u.id === id);
      if (!person) continue;
      const row = byPerson.get(id);
      if (row) row.ids.push(n.id);
      else byPerson.set(id, { person, ids: [n.id], at: n.createdAt });
    }
    return [...byPerson.values()];
  }, [inbox, users]);
  const settle = (person: User) => requests.find((r) => r.person.id === person.id)?.ids.forEach((id) => markRead.mutate(id));

  // A password request link (/manager/employees?reset=<id>) opens their new password straight away
  useEffect(() => {
    const id = params.get("reset");
    if (!id || !users) return;
    const person = users.find((u) => u.id === id);
    if (person) setPasswordFor(person);
    setParams({}, { replace: true });
  }, [params, users, setParams]);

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

  const onAddAdmin = ({ name: _name, ...data }: OwnerForm) => {
    createUser.mutate({ ...data, role: "SYSTEM_ADMIN" }, { onSuccess: () => { setShowNewAdmin(false); adminForm.reset(); } });
  };

  const onDelete = (user: User) => {
    confirmAction({
      title: `Delete ${user.firstName} ${user.lastName} for good?`,
      body: "Their holidays and notifications are removed and their shifts become open. This can't be undone.",
      confirmLabel: "Delete",
    }).then((ok) => ok && deleteUser.mutate(user.id, { onSuccess: () => qc.invalidateQueries({ queryKey: ["businesses"] }) }));
  };

  const refreshCounts = () => qc.invalidateQueries({ queryKey: ["businesses"] });
  const reactivate = (user: User) => enableUser.mutate(user.id, { onSuccess: refreshCounts });
  // Easy to undo, so no confirm: they're signed out at once and can't sign back in
  const deactivate = (user: User) =>
    disableUser.mutate(user.id, {
      onSuccess: () => {
        refreshCounts();
        toast(`${user.firstName} ${user.lastName} deactivated`, "info", { action: { label: "Undo", onClick: () => reactivate(user) } });
      },
      onError: (err: any) => toast(err.response?.data?.error?.message || "Couldn't deactivate them", "error"),
    });
  const signOutEverywhere = (user: User) =>
    confirmAction({
      title: `Sign ${user.firstName} out of every device?`,
      body: "Every phone and computer they're signed in on goes back to the sign-in page within a few minutes. Their password doesn't change.",
      confirmLabel: "Sign out",
    }).then(
      (ok) =>
        ok &&
        signOut.mutate(user.id, {
          onSuccess: ({ sessions }) => toast(sessions ? `${user.firstName} signed out of ${sessions} ${sessions === 1 ? "device" : "devices"}` : `${user.firstName} wasn't signed in anywhere`, "success"),
        }),
    );

  const personMenu = (u: User, { admin = false } = {}) => (
    <Menu
      label={`Options for ${u.firstName} ${u.lastName}`}
      items={[
        { label: "Edit details", icon: Pencil, onSelect: () => setEditing(u), hidden: admin },
        { label: "Reset password", icon: KeyRound, onSelect: () => setPasswordFor(u) },
        { label: "Sign out of every device", icon: LogOut, onSelect: () => signOutEverywhere(u) },
        { label: "Deactivate", icon: UserX, onSelect: () => deactivate(u), danger: true, hidden: !u.active },
        { label: "Reactivate", icon: UserCheck, onSelect: () => reactivate(u), hidden: !!u.active },
        { label: "Delete for good", icon: Trash2, onSelect: () => onDelete(u), danger: true, hidden: admin },
      ]}
    />
  );

  return (
    <>
      <TopBar
        title="System admin"
        subtitle={
          businesses && users
            ? `${businesses.length} ${businesses.length === 1 ? "business" : "businesses"} · ${everyone.length} ${everyone.length === 1 ? "person" : "people"}`
            : undefined
        }
        actions={
          <Button onClick={() => setShowNewBusiness(true)}>
            <Plus className="h-4 w-4" /> New business
          </Button>
        }
      />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        {requests.length > 0 && (
          <Card padding={false} className="overflow-hidden border-warn/40">
            <CardHeader
              title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-warn" /> Can't sign in</span>}
              subtitle="These owners asked for a new password"
              divided
            />
            <ul className="divide-y divide-line-soft">
              {requests.map(({ person, ids, at }) => (
                <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar firstName={person.firstName} lastName={person.lastName} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{person.firstName} {person.lastName}</p>
                      <p className="truncate text-[13px] text-fg-3">
                        {person.email} · {businessName(person.businessId)} · asked {whenText(at)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => ids.forEach((id) => markRead.mutate(id))}>Dismiss</Button>
                    <Button size="sm" onClick={() => setPasswordFor(person)}>
                      <KeyRound className="h-4 w-4" /> Set a new password
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card padding={false} className="overflow-hidden">
          <CardHeader title={<span className="flex items-center gap-2"><Building2 className="h-4 w-4 text-fg-3" /> Businesses</span>} divided />
          {businessesLoading ? (
            <ListSkeleton rows={3} />
          ) : !businesses?.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">No businesses yet.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {businesses.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-iris-soft text-sm font-semibold text-iris-ink">
                      {b.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold">{b.name}</p>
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
                    <Button size="sm" variant="secondary" onClick={() => setActivityForBusiness(b.id)}>
                      <History className="h-4 w-4" /> Activity
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setOwnerForBusiness(b.id)}>
                      <UserPlus className="h-4 w-4" /> Add owner
                    </Button>
                    <Menu
                      label={`Options for ${b.name}`}
                      items={[
                        { label: "Rename", icon: Pencil, onSelect: () => setBusinessToRename(b) },
                        { label: "Delete business", icon: Trash2, onSelect: () => setBusinessToDelete(b), danger: true },
                      ]}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-fg-3" /> People</span>}
            divided
            actions={
              <>
                {businesses && businesses.length > 1 && (
                  <select
                    aria-label="Business"
                    value={businessFilter}
                    onChange={(e) => setBusinessFilter(e.target.value)}
                    className={`${compactFieldClass} cursor-pointer`}
                  >
                    <option value="">All businesses</option>
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                )}
                <select
                  aria-label="Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as "" | "deactivated")}
                  className={`${compactFieldClass} cursor-pointer`}
                >
                  <option value="">Everyone</option>
                  <option value="deactivated">Deactivated</option>
                </select>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
                  <input
                    type="search"
                    aria-label="Search people"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search people"
                    className={`${compactFieldClass} w-[200px] pl-8`}
                  />
                </div>
              </>
            }
          />
          {usersLoading ? (
            <ListSkeleton rows={3} />
          ) : !people.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">No people found.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {people.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar firstName={u.firstName} lastName={u.lastName} className={!u.active ? "opacity-50" : undefined} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{u.firstName} {u.lastName}</p>
                      <p className="truncate text-[13px] text-fg-3">
                        {u.email} · {businessName(u.businessId)}
                        {u.location ? ` · ${u.location.name}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge variant={u.role === "OWNER" ? "purple" : u.role === "MANAGER" ? "blue" : "gray"}>{roleLabel(u)}</Badge>
                    {!u.active && <Badge variant="red">Deactivated</Badge>}
                    {personMenu(u)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-fg-3" /> Admins</span>}
            subtitle="Can set up businesses and help anyone who's locked out"
            divided
            actions={
              <Button size="sm" variant="secondary" onClick={() => setShowNewAdmin(true)}>
                <UserPlus className="h-4 w-4" /> Add admin
              </Button>
            }
          />
          {usersLoading ? (
            <ListSkeleton rows={1} />
          ) : (
            <ul className="divide-y divide-line-soft">
              {admins.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar firstName={u.firstName} lastName={u.lastName} className={!u.active ? "opacity-50" : undefined} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{u.firstName} {u.lastName}</p>
                      <p className="truncate text-[13px] text-fg-3">{u.email}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {u.id === me ? <Badge variant="blue">You</Badge> : !u.active && <Badge variant="red">Deactivated</Badge>}
                    {/* Your own password is changed in Settings */}
                    {u.id !== me && personMenu(u, { admin: true })}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!usersLoading && admins.length < 2 && (
            <p className="border-t border-line-soft px-4 py-3 text-[13px] text-fg-3 sm:px-5">
              You're the only admin. If you forget your password no one can reset it, so consider adding a second admin.
            </p>
          )}
        </Card>
      </div>

      <Modal open={showNewBusiness} onClose={() => setShowNewBusiness(false)} title="New business">
        <form onSubmit={businessForm.handleSubmit(onCreateBusiness)} className="flex flex-col gap-4">
          <Input id="businessName" label="Business name" {...businessForm.register("name", { required: true })} />
          <p className="text-[13px] font-medium text-fg-2 -mb-2">Owner</p>
          <OwnerFields register={businessForm.register} />
          <p className="text-[12px] text-gray-500 -mt-2">The owner can then add stores, store managers and staff.</p>
          <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="secondary" type="button" onClick={() => setShowNewBusiness(false)}>Cancel</Button>
            <Button type="submit" loading={createBusiness.isPending}>Create</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!ownerForBusiness} onClose={() => setOwnerForBusiness(null)} title={`Add owner · ${businessName(ownerForBusiness)}`}>
        <form onSubmit={ownerForm.handleSubmit(onAddOwner)} className="flex flex-col gap-4">
          <OwnerFields register={ownerForm.register} />
          <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button variant="secondary" type="button" onClick={() => setOwnerForBusiness(null)}>Cancel</Button>
            <Button type="submit" loading={createUser.isPending}>Create</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={showNewAdmin}
        onClose={() => setShowNewAdmin(false)}
        dirty={adminForm.formState.isDirty}
        title="Add admin"
        description="They can see and change every business, so only add people you trust"
        footer={
          <div className={footerClass}>
            <Button variant="secondary" type="button" onClick={() => setShowNewAdmin(false)}>Cancel</Button>
            <Button type="submit" form="admin-new-admin-form" loading={createUser.isPending}>Add admin</Button>
          </div>
        }
      >
        <form id="admin-new-admin-form" onSubmit={adminForm.handleSubmit(onAddAdmin)} className="flex flex-col gap-4">
          <OwnerFields register={adminForm.register} />
        </form>
      </Modal>

      <SetPasswordModal person={passwordFor} onClose={() => setPasswordFor(null)} onDone={settle} />
      <EditPersonModal person={editing} onClose={() => setEditing(null)} />
      <RenameBusinessModal business={businessToRename} onClose={() => setBusinessToRename(null)} />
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
